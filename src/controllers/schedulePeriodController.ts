import type { Prisma, SchedulePeriod } from "../generated/prisma/client.js";
import type { Request, Response } from "express";

import { prisma } from "../config/prisma.js";
import { HttpError } from "../middleware/errorHandler.js";
import * as schedulingService from "../services/schedulingService.js";
import { addDays, formatDate } from "../services/schedulingService.js";
import { paramValue } from "../utils/params.js";
import { paginated, parsePagination } from "../utils/pagination.js";
import type {
  CreatePeriodBody,
  GeneratePeriodBody,
  UpdatePeriodBody,
} from "../validation/schemas.js";

const MAX_PERIOD_DAYS = 366;
const DAY_MS = 86_400_000;

function parseDateInput(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

const periodSelect = {
  id: true,
  organizationId: true,
  name: true,
  startDate: true,
  endDate: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { schedules: true } },
} as const;

async function getPeriodOrThrow(organizationId: string, periodId: string): Promise<SchedulePeriod> {
  const period = await prisma.schedulePeriod.findFirst({
    where: { id: periodId, organizationId },
  });
  if (!period) throw new HttpError(404, "Schedule period not found");
  return period;
}

function assertValidRange(start: Date, end: Date): void {
  if (end.getTime() < start.getTime()) {
    throw new HttpError(400, "endDate must be on or after startDate");
  }
  if ((end.getTime() - start.getTime()) / DAY_MS >= MAX_PERIOD_DAYS) {
    throw new HttpError(400, `Period must not exceed ${MAX_PERIOD_DAYS} days`);
  }
}

/**
 * Periods are a single timeline per organization (generation seeds
 * fairness/streaks from earlier periods), so ranges must not overlap.
 * Callers hold the per-org advisory lock, making this check race-free.
 */
async function assertNoOverlap(
  tx: Prisma.TransactionClient,
  organizationId: string,
  startDate: Date,
  endDate: Date,
  excludePeriodId?: string,
): Promise<void> {
  const clash = await tx.schedulePeriod.findFirst({
    where: {
      organizationId,
      ...(excludePeriodId ? { id: { not: excludePeriodId } } : {}),
      startDate: { lte: endDate },
      endDate: { gte: startDate },
    },
    select: { id: true },
  });
  if (clash) {
    throw new HttpError(409, "Schedule period overlaps an existing period for this organization");
  }
}

export const createPeriod = async (req: Request, res: Response) => {
  const body = req.body as CreatePeriodBody;
  const organizationId = paramValue(req.params.organizationId);
  const startDate = parseDateInput(body.startDate);
  const endDate = parseDateInput(body.endDate);
  const period = await prisma.$transaction(async (tx) => {
    await schedulingService.lockOrganizationAdvisory(tx, organizationId);
    await assertNoOverlap(tx, organizationId, startDate, endDate);
    return tx.schedulePeriod.create({
      data: { organizationId, name: body.name, startDate, endDate },
      select: periodSelect,
    });
  });
  res.status(201).json({ message: "Schedule period created", period });
};

export const listPeriods = async (req: Request, res: Response) => {
  const organizationId = paramValue(req.params.organizationId);
  const pagination = parsePagination(req.query);
  const [periods, total] = await prisma.$transaction([
    prisma.schedulePeriod.findMany({
      where: { organizationId },
      select: periodSelect,
      orderBy: [{ startDate: "asc" }, { id: "asc" }],
      skip: pagination.skip,
      take: pagination.limit,
    }),
    prisma.schedulePeriod.count({ where: { organizationId } }),
  ]);
  res.json(paginated(periods, total, pagination));
};

export const getPeriod = async (req: Request, res: Response) => {
  const period = await prisma.schedulePeriod.findFirst({
    where: {
      id: paramValue(req.params.periodId),
      organizationId: paramValue(req.params.organizationId),
    },
    select: periodSelect,
  });
  if (!period) throw new HttpError(404, "Schedule period not found");
  res.json(period);
};

export const updatePeriod = async (req: Request, res: Response) => {
  const body = req.body as UpdatePeriodBody;
  const organizationId = paramValue(req.params.organizationId);
  const periodId = paramValue(req.params.periodId);
  const period = await prisma.$transaction(async (tx) => {
    const locked = await schedulingService.lockPeriodRow(tx, organizationId, periodId);
    if (!locked) throw new HttpError(404, "Schedule period not found");
    if (locked.status === "PUBLISHED") {
      throw new HttpError(409, "Published periods cannot be modified");
    }

    const startDate =
      body.startDate !== undefined ? parseDateInput(body.startDate) : locked.startDate;
    const endDate = body.endDate !== undefined ? parseDateInput(body.endDate) : locked.endDate;
    assertValidRange(startDate, endDate);

    await schedulingService.lockOrganizationAdvisory(tx, organizationId);
    await assertNoOverlap(tx, organizationId, startDate, endDate, periodId);

    return tx.schedulePeriod.update({
      where: { id: periodId },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.startDate !== undefined ? { startDate } : {}),
        ...(body.endDate !== undefined ? { endDate } : {}),
      },
      select: periodSelect,
    });
  });
  res.json({ message: "Schedule period updated", period });
};

export const deletePeriod = async (req: Request, res: Response) => {
  const organizationId = paramValue(req.params.organizationId);
  const periodId = paramValue(req.params.periodId);
  await prisma.$transaction(async (tx) => {
    const locked = await schedulingService.lockPeriodRow(tx, organizationId, periodId);
    if (!locked) throw new HttpError(404, "Schedule period not found");
    if (locked.status === "PUBLISHED") {
      throw new HttpError(409, "Published periods cannot be deleted");
    }
    await tx.schedulePeriod.delete({ where: { id: periodId } });
  });
  res.json({ message: "Schedule period deleted" });
};

export const generate = async (req: Request, res: Response) => {
  const result = await schedulingService.generateForPeriod(
    paramValue(req.params.organizationId),
    paramValue(req.params.periodId),
    req.body as GeneratePeriodBody,
  );
  res.status(201).json({ message: "Schedule generated", ...result });
};

export const publish = async (req: Request, res: Response) => {
  const organizationId = paramValue(req.params.organizationId);
  const periodId = paramValue(req.params.periodId);
  const period = await prisma.$transaction(async (tx) => {
    const locked = await schedulingService.lockPeriodRow(tx, organizationId, periodId);
    if (!locked) throw new HttpError(404, "Schedule period not found");
    if (locked.status === "PUBLISHED") {
      return tx.schedulePeriod.findUniqueOrThrow({
        where: { id: periodId },
        select: periodSelect,
      });
    }
    // Lock master data so the employee/role deletion guards (which lock
    // their own row first) serialize against this publish.
    await tx.$queryRaw`SELECT "id" FROM "employees" WHERE "organizationId" = ${organizationId}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "roles" WHERE "organizationId" = ${organizationId}::uuid FOR UPDATE`;

    // Publish locks the schedule in as the record of record, so it must
    // be a complete, in-range generation — never empty, never stale
    // (dates edited after generation), never below coverage minimums.
    const total = await tx.schedule.count({ where: { periodId } });
    if (total === 0) {
      throw new HttpError(409, "Generate assignments before publishing this period");
    }
    const days = Math.round((locked.endDate.getTime() - locked.startDate.getTime()) / DAY_MS) + 1;
    const bounds = await tx.schedule.aggregate({
      where: { periodId },
      _min: { date: true },
      _max: { date: true },
    });
    const dateGroups = await tx.schedule.groupBy({ by: ["date"], where: { periodId } });
    if (
      !bounds._min.date ||
      !bounds._max.date ||
      bounds._min.date.getTime() < locked.startDate.getTime() ||
      bounds._max.date.getTime() > locked.endDate.getTime() ||
      dateGroups.length !== days
    ) {
      throw new HttpError(
        409,
        "Schedule is stale or incomplete for this period; regenerate before publishing",
      );
    }

    const roles = await tx.role.findMany({
      where: { organizationId },
      select: { id: true, name: true, minPerDay: true },
    });
    const rolesWithMinimum = roles.filter((role) => role.minPerDay > 0);
    if (rolesWithMinimum.length > 0) {
      const workGroups = await tx.schedule.groupBy({
        by: ["date", "roleId"],
        where: { periodId, status: "work", roleId: { not: null } },
        _count: { _all: true },
      });
      const counts = new Map(
        workGroups.map((group) => [`${formatDate(group.date)}|${group.roleId}`, group._count._all]),
      );
      const unmet: Array<{ date: string; roleId: string; roleName: string; missing: number }> = [];
      for (const role of rolesWithMinimum) {
        for (let offset = 0; offset < days; offset++) {
          const date = formatDate(addDays(locked.startDate, offset));
          const have = counts.get(`${date}|${role.id}`) ?? 0;
          if (have < role.minPerDay) {
            unmet.push({
              date,
              roleId: role.id,
              roleName: role.name,
              missing: role.minPerDay - have,
            });
          }
        }
      }
      if (unmet.length > 0) {
        throw new HttpError(422, "Cannot meet minimum per-day role coverage", unmet);
      }
    }

    return tx.schedulePeriod.update({
      where: { id: periodId },
      data: { status: "PUBLISHED" },
      select: periodSelect,
    });
  });
  res.json({ message: "Schedule period published", period });
};

const DATE_QUERY_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseQueryDate(value: unknown, name: string): Date | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !DATE_QUERY_RE.test(value)) {
    throw new HttpError(400, `Query parameter "${name}" must use YYYY-MM-DD format`);
  }
  const parsed = parseDateInput(value);
  if (Number.isNaN(parsed.getTime()) || formatDate(parsed) !== value) {
    throw new HttpError(400, `Query parameter "${name}" is not a valid date`);
  }
  return parsed;
}

export const listAssignments = async (req: Request, res: Response) => {
  const period = await getPeriodOrThrow(
    paramValue(req.params.organizationId),
    paramValue(req.params.periodId),
  );

  const pagination = parsePagination(req.query);
  const from = parseQueryDate(req.query.from, "from") ?? period.startDate;
  const to = parseQueryDate(req.query.to, "to") ?? period.endDate;
  const rangeStart = from > period.startDate ? from : period.startDate;
  const rangeEnd = to < period.endDate ? to : period.endDate;
  if (rangeStart.getTime() > rangeEnd.getTime()) {
    res.json(paginated([], 0, pagination));
    return;
  }

  const where = {
    periodId: period.id,
    date: { gte: rangeStart, lte: rangeEnd },
  };
  const [rows, total] = await prisma.$transaction([
    prisma.schedule.findMany({
      where,
      select: {
        id: true,
        employeeId: true,
        roleId: true,
        date: true,
        status: true,
        employee: {
          select: {
            name: true,
          },
        },
        // The role snapshot from generation time, not the employee's
        // current role — published history must not drift with master data.
        role: { select: { name: true } },
      },
      orderBy: [{ date: "asc" }, { employeeId: "asc" }],
      skip: pagination.skip,
      take: pagination.limit,
    }),
    prisma.schedule.count({ where }),
  ]);

  res.json(
    paginated(
      rows.map((row) => ({
        id: row.id,
        periodId: period.id,
        employeeId: row.employeeId,
        employeeName: row.employee?.name ?? "N/A",
        employeeRole: row.role?.name ?? null,
        roleId: row.roleId,
        date: formatDate(row.date),
        status: row.status,
      })),
      total,
      pagination,
    ),
  );
};
