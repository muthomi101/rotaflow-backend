import type { Request, Response } from "express";

import { prisma } from "../config/prisma.js";
import { HttpError } from "../middleware/errorHandler.js";
import { paramValue } from "../utils/params.js";
import { paginated, parsePagination } from "../utils/pagination.js";
import type { CreateRoleBody, UpdateRoleBody } from "../validation/schemas.js";

// Create a new role for an organization
export const createRole = async (req: Request, res: Response) => {
  const body = req.body as CreateRoleBody;
  const organizationId = paramValue(req.params.organizationId);

  const existingRole = await prisma.role.findFirst({
    where: { name: body.name, organizationId },
  });
  if (existingRole) {
    throw new HttpError(400, "Role already exists");
  }

  const role = await prisma.role.create({
    data: {
      name: body.name,
      description: body.description,
      minPerDay: body.minPerDay ?? 1,
      organizationId,
    },
  });
  res.status(201).json({ message: "Role created", role });
};

// Get all roles for an organization
export const getRoles = async (req: Request, res: Response) => {
  const organizationId = paramValue(req.params.organizationId);
  const pagination = parsePagination(req.query);
  const [roles, total] = await prisma.$transaction([
    prisma.role.findMany({
      where: { organizationId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: pagination.skip,
      take: pagination.limit,
    }),
    prisma.role.count({ where: { organizationId } }),
  ]);
  res.status(200).json(paginated(roles, total, pagination));
};

// Get a single role by id
export const getRoleById = async (req: Request, res: Response) => {
  const role = await prisma.role.findFirst({
    where: {
      id: paramValue(req.params.id),
      organizationId: paramValue(req.params.organizationId),
    },
  });
  if (!role) throw new HttpError(404, "Role not found");
  res.status(200).json(role);
};

// Update a role by id
export const updateRole = async (req: Request, res: Response) => {
  const body = req.body as UpdateRoleBody;
  const organizationId = paramValue(req.params.organizationId);
  const id = paramValue(req.params.id);

  const role = await prisma.role.findFirst({ where: { id, organizationId } });
  if (!role) throw new HttpError(404, "Role not found");

  const updated = await prisma.role.update({
    where: { id },
    data: {
      name: body.name ?? role.name,
      description: body.description ?? role.description,
      minPerDay: body.minPerDay ?? role.minPerDay,
    },
  });

  res.status(200).json({ message: "Role updated", role: updated });
};

// Delete a role by id
export const deleteRole = async (req: Request, res: Response) => {
  const organizationId = paramValue(req.params.organizationId);
  const id = paramValue(req.params.id);

  const role = await prisma.role.findFirst({ where: { id, organizationId } });
  if (!role) throw new HttpError(404, "Role not found");

  await prisma.role.delete({ where: { id } });
  res.status(200).json({ message: "Role deleted" });
};
