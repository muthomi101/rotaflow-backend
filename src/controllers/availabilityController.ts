import type { Request, Response } from "express";

import { prisma } from "../config/prisma.js";
import { HttpError } from "../middleware/errorHandler.js";
import { paramValue } from "../utils/params.js";
import { paginated, parsePagination } from "../utils/pagination.js";
import type { CreateAvailabilityBody } from "../validation/schemas.js";

function parseDateInput(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

async function assertEmployeeInOrganization(
  organizationId: string,
  employeeId: string,
): Promise<void> {
  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, organizationId },
  });
  if (!employee) throw new HttpError(404, "Employee not found");
}

export const createAvailability = async (req: Request, res: Response) => {
  const organizationId = paramValue(req.params.organizationId);
  const employeeId = paramValue(req.params.id);
  const body = req.body as CreateAvailabilityBody;

  await assertEmployeeInOrganization(organizationId, employeeId);

  const availability = await prisma.employeeAvailability.create({
    data: {
      organizationId,
      employeeId,
      startDate: parseDateInput(body.startDate),
      endDate: parseDateInput(body.endDate),
      reason: body.reason,
    },
  });
  res.status(201).json({ message: "Availability created", availability });
};

export const listAvailabilities = async (req: Request, res: Response) => {
  const organizationId = paramValue(req.params.organizationId);
  const employeeId = paramValue(req.params.id);

  await assertEmployeeInOrganization(organizationId, employeeId);

  const pagination = parsePagination(req.query);
  const where = { employeeId, organizationId };
  const [availabilities, total] = await prisma.$transaction([
    prisma.employeeAvailability.findMany({
      where,
      orderBy: [{ startDate: "asc" }, { id: "asc" }],
      skip: pagination.skip,
      take: pagination.limit,
    }),
    prisma.employeeAvailability.count({ where }),
  ]);
  res.json(paginated(availabilities, total, pagination));
};

export const deleteAvailability = async (req: Request, res: Response) => {
  const organizationId = paramValue(req.params.organizationId);
  const employeeId = paramValue(req.params.id);
  const availabilityId = paramValue(req.params.availabilityId);

  const availability = await prisma.employeeAvailability.findFirst({
    where: { id: availabilityId, employeeId, organizationId },
  });
  if (!availability) throw new HttpError(404, "Availability not found");

  await prisma.employeeAvailability.delete({ where: { id: availabilityId } });
  res.json({ message: "Availability deleted" });
};
