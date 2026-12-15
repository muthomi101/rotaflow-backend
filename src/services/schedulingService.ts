import { prisma } from "../config/prisma.js";
import { HttpError } from "../middleware/errorHandler.js";
import type { GeneratePeriodBody } from "../validation/schemas.js";
import { buildSchedule, type EngineEmployee } from "./schedulingEngine.js";

const DAY_MS = 86_400_000;
/** Work days before the period start that seed cross-period fairness. */
const PRIOR_LOAD_WINDOW_DAYS = 56;
/** Days before the period start inspected for consecutive-work streaks. */
const STRETCH_SEED_WINDOW_DAYS = 14;

export function addDays(date: Date, n: number): Date {
  return new Date(date.getTime() + n * DAY_MS);
}

export function diffDays(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / DAY_MS);
}

export function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export interface GenerateResult {
  periodId: string;
  assignmentsCreated: number;
  days: number;
  employees: number;
}

/**
 * Generate (or regenerate) a DRAFT period's assignments. Replaces the
 * period's existing rows atomically; refuses PUBLISHED periods (409) and
 * reports unmet per-day role coverage as 422 without persisting anything.
 */
export async function generateForPeriod(
  organizationId: string,
  periodId: string,
  options: GeneratePeriodBody,
): Promise<GenerateResult> {
  const period = await prisma.schedulePeriod.findFirst({
    where: { id: periodId, organizationId },
  });
  if (!period) throw new HttpError(404, "Schedule period not found");
  if (period.status === "PUBLISHED") {
    throw new HttpError(409, "Period is published and cannot be regenerated");
  }

  const days = diffDays(period.startDate, period.endDate) + 1;

  const [employees, roles, availabilities] = await Promise.all([
    prisma.employee.findMany({
      where: { organizationId },
      select: { id: true, roleId: true, createdAt: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    prisma.role.findMany({
      where: { organizationId },
      select: { id: true, name: true, minPerDay: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    prisma.employeeAvailability.findMany({
      where: {
        organizationId,
        startDate: { lte: period.endDate },
        endDate: { gte: period.startDate },
      },
      select: { employeeId: true, startDate: true, endDate: true },
    }),
  ]);

  if (employees.length === 0) {
    throw new HttpError(404, "No employees found");
  }
  const employeeIds = employees.map((emp) => emp.id);

  // Continuity seeds from earlier dated schedules.
  const [priorLoadGroups, priorRows] = await Promise.all([
    prisma.schedule.groupBy({
      by: ["employeeId"],
      where: {
        organizationId,
        employeeId: { in: employeeIds },
        status: "work",
        date: {
          gte: addDays(period.startDate, -PRIOR_LOAD_WINDOW_DAYS),
          lt: period.startDate,
        },
      },
      _count: { _all: true },
    }),
    prisma.schedule.findMany({
      where: {
        organizationId,
        employeeId: { in: employeeIds },
        date: {
          gte: addDays(period.startDate, -STRETCH_SEED_WINDOW_DAYS),
          lt: period.startDate,
        },
      },
      select: { employeeId: true, date: true, status: true },
      orderBy: { date: "asc" },
    }),
  ]);

  const priorLoad = new Map<string, number>(
    priorLoadGroups.map((group) => [group.employeeId, group._count._all]),
  );

  // Trailing consecutive-work streak ending the day before the period.
  // A missing day breaks the streak (conservative: never assume work).
  const priorByEmployee = new Map<string, Map<string, string>>();
  for (const row of priorRows) {
    const byDate = priorByEmployee.get(row.employeeId) ?? new Map<string, string>();
    byDate.set(formatDate(row.date), row.status);
    priorByEmployee.set(row.employeeId, byDate);
  }
  const stretchSeedFor = (employeeId: string): number => {
    const byDate = priorByEmployee.get(employeeId);
    if (!byDate) return 0;
    let streak = 0;
    for (let offset = 1; offset <= STRETCH_SEED_WINDOW_DAYS; offset++) {
      const key = formatDate(addDays(period.startDate, -offset));
      if (byDate.get(key) === "work") streak++;
      else break;
    }
    return streak;
  };

  const unavailableByEmployee = new Map<
    string,
    Array<{ startOffset: number; endOffset: number }>
  >();
  for (const availability of availabilities) {
    const entry = {
      startOffset: Math.max(0, diffDays(period.startDate, availability.startDate)),
      endOffset: Math.min(days - 1, diffDays(period.startDate, availability.endDate)),
    };
    if (entry.endOffset < entry.startOffset) continue;
    const list = unavailableByEmployee.get(availability.employeeId) ?? [];
    list.push(entry);
    unavailableByEmployee.set(availability.employeeId, list);
  }

  const engineEmployees: EngineEmployee[] = employees.map((emp) => ({
    id: emp.id,
    roleId: emp.roleId,
    createdAt: emp.createdAt.toISOString(),
    priorLoad: priorLoad.get(emp.id) ?? 0,
    stretchSeed: stretchSeedFor(emp.id),
    unavailable: unavailableByEmployee.get(emp.id) ?? [],
  }));

  const result = buildSchedule(
    engineEmployees,
    roles.map((role) => ({ id: role.id, minPerDay: role.minPerDay })),
    {
      days,
      minRestDaysPerWeek: options.minRestDaysPerWeek,
      maxConsecutiveWorkDays: options.maxConsecutiveWorkDays,
    },
  );

  if (result.unfilled.length > 0) {
    const roleNames = new Map(roles.map((role) => [role.id, role.name]));
    throw new HttpError(
      422,
      "Cannot meet minimum per-day role coverage",
      result.unfilled.map((entry) => ({
        date: formatDate(addDays(period.startDate, entry.dayOffset)),
        roleId: entry.roleId,
        roleName: roleNames.get(entry.roleId) ?? "Unknown role",
        missing: entry.missing,
      })),
    );
  }

  await prisma.$transaction([
    prisma.schedule.deleteMany({ where: { periodId } }),
    prisma.schedule.createMany({
      data: result.assignments.map((assignment) => ({
        organizationId,
        periodId,
        employeeId: assignment.employeeId,
        date: addDays(period.startDate, assignment.dayOffset),
        status: assignment.status,
        roleId: assignment.roleId,
      })),
    }),
  ]);

  return {
    periodId,
    assignmentsCreated: result.assignments.length,
    days,
    employees: employees.length,
  };
}
