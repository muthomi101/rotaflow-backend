import type { SchedulePeriod } from "../generated/prisma/client.js";
import type { Request, Response } from "express";

import { prisma } from "../config/prisma.js";
import { HttpError } from "../middleware/errorHandler.js";
import * as schedulingService from "../services/schedulingService.js";
import { formatDate } from "../services/schedulingService.js";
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

export const createPeriod = async (req: Request, res: Response) => {
  const body = req.body as CreatePeriodBody;
  const period = await prisma.schedulePeriod.create({
    data: {
      organizationId: paramValue(req.params.organizationId),
      name: body.name,
      startDate: parseDateInput(body.startDate),
      endDate: parseDateInput(body.endDate),
    },
    select: periodSelect,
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
  const existing = await getPeriodOrThrow(organizationId, paramValue(req.params.periodId));
  if (existing.status === "PUBLISHED") {
    throw new HttpError(409, "Published periods cannot be modified");
  }

  const startDate =
    body.startDate !== undefined ? parseDateInput(body.startDate) : existing.startDate;
  const endDate = body.endDate !== undefined ? parseDateInput(body.endDate) : existing.endDate;
  assertValidRange(startDate, endDate);

  const period = await prisma.schedulePeriod.update({
    where: { id: existing.id },
    data: {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.startDate !== undefined ? { startDate } : {}),
      ...(body.endDate !== undefined ? { endDate } : {}),
    },
    select: periodSelect,
  });
  res.json({ message: "Schedule period updated", period });
};

export const deletePeriod = async (req: Request, res: Response) => {
  const existing = await getPeriodOrThrow(
    paramValue(req.params.organizationId),
    paramValue(req.params.periodId),
  );
  if (existing.status === "PUBLISHED") {
    throw new HttpError(409, "Published periods cannot be deleted");
  }
  await prisma.schedulePeriod.delete({ where: { id: existing.id } });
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
  const existing = await getPeriodOrThrow(
    paramValue(req.params.organizationId),
    paramValue(req.params.periodId),
  );
  const period =
    existing.status === "PUBLISHED"
      ? await prisma.schedulePeriod.findUniqueOrThrow({
          where: { id: existing.id },
          select: periodSelect,
        })
      : await prisma.schedulePeriod.update({
          where: { id: existing.id },
          data: { status: "PUBLISHED" },
          select: periodSelect,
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
            role: { select: { name: true } },
          },
        },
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
        employeeRole: row.employee?.role?.name ?? null,
        roleId: row.roleId,
        date: formatDate(row.date),
        status: row.status,
      })),
      total,
      pagination,
    ),
  );
};
