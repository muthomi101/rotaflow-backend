import type { Request, Response } from "express";

import { prisma } from "../config/prisma.js";
import { HttpError } from "../middleware/errorHandler.js";
import { paramValue } from "../utils/params.js";
import { paginated, parsePagination } from "../utils/pagination.js";
import type { CreateEmployeeBody, UpdateEmployeeBody } from "../validation/schemas.js";

const employeeInclude = {
  role: { select: { id: true, name: true, description: true } },
} as const;

async function findRoleForOrganization(roleId: string, organizationId: string) {
  return prisma.role.findFirst({ where: { id: roleId, organizationId } });
}

export const createEmployee = async (req: Request, res: Response) => {
  const organizationId = paramValue(req.params.organizationId);
  const body = req.body as CreateEmployeeBody;

  if (body.roleId) {
    const foundRole = await findRoleForOrganization(body.roleId, organizationId);
    if (!foundRole) {
      throw new HttpError(400, "Role not found for this organization");
    }
  }

  const employee = await prisma.employee.create({
    data: {
      name: body.name,
      nationalId: body.nationalId,
      phoneNumber: body.phoneNumber,
      email: body.email,
      organizationId,
      roleId: body.roleId,
    },
    include: employeeInclude,
  });

  res.status(201).json({ message: "Employee created", employee });
};

export const getEmployees = async (req: Request, res: Response) => {
  const organizationId = paramValue(req.params.organizationId);
  const pagination = parsePagination(req.query);
  const [employees, total] = await prisma.$transaction([
    prisma.employee.findMany({
      where: { organizationId },
      include: employeeInclude,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: pagination.skip,
      take: pagination.limit,
    }),
    prisma.employee.count({ where: { organizationId } }),
  ]);
  res.json(paginated(employees, total, pagination));
};

export const getEmployeeById = async (req: Request, res: Response) => {
  const employee = await prisma.employee.findFirst({
    where: {
      id: paramValue(req.params.id),
      organizationId: paramValue(req.params.organizationId),
    },
    include: employeeInclude,
  });
  if (!employee) throw new HttpError(404, "Employee not found");
  res.json(employee);
};

export const updateEmployee = async (req: Request, res: Response) => {
  const organizationId = paramValue(req.params.organizationId);
  const id = paramValue(req.params.id);
  const body = req.body as UpdateEmployeeBody;

  const employee = await prisma.employee.findFirst({
    where: { id, organizationId },
  });
  if (!employee) throw new HttpError(404, "Employee not found");

  if (body.roleId) {
    const foundRole = await findRoleForOrganization(body.roleId, organizationId);
    if (!foundRole) {
      throw new HttpError(400, "Role not found for this organization");
    }
  }

  const updated = await prisma.employee.update({
    where: { id },
    data: {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.nationalId !== undefined ? { nationalId: body.nationalId } : {}),
      ...(body.phoneNumber !== undefined ? { phoneNumber: body.phoneNumber } : {}),
      ...(body.email !== undefined ? { email: body.email } : {}),
      ...(body.roleId !== undefined ? { roleId: body.roleId } : {}),
    },
    include: employeeInclude,
  });

  res.json({ message: "Employee updated", employee: updated });
};

export const deleteEmployee = async (req: Request, res: Response) => {
  const organizationId = paramValue(req.params.organizationId);
  const id = paramValue(req.params.id);

  await prisma.$transaction(async (tx) => {
    // Lock the employee row first: publish locks the org's employee rows,
    // so this guard serializes against a publish instead of racing it.
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "employees"
      WHERE "id" = ${id}::uuid AND "organizationId" = ${organizationId}::uuid FOR UPDATE`;
    if (!locked[0]) throw new HttpError(404, "Employee not found");

    // Published periods are the record of record: deleting the employee
    // would silently erase their assignments from published history.
    const published = await tx.schedule.findFirst({
      where: { employeeId: id, organizationId, period: { is: { status: "PUBLISHED" } } },
      select: { id: true },
    });
    if (published) {
      throw new HttpError(
        409,
        "Employee has assignments in a published period and cannot be deleted",
      );
    }

    await tx.schedule.deleteMany({ where: { employeeId: id } });
    await tx.employee.delete({ where: { id } });
  });

  res.status(200).json({ message: "Employee deleted" });
};
