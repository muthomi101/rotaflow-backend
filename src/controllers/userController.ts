import bcrypt from "bcryptjs";
import type { Request, Response } from "express";

import { prisma } from "../config/prisma.js";
import { HttpError } from "../middleware/errorHandler.js";
import { publicUserSelect } from "../services/authService.js";
import { lockOrganizationAdvisory } from "../utils/advisoryLock.js";
import { paramValue } from "../utils/params.js";
import { paginated, parsePagination } from "../utils/pagination.js";
import type { CreateUserBody, UpdateUserBody } from "../validation/schemas.js";

export const createUser = async (req: Request, res: Response) => {
  const body = req.body as CreateUserBody;
  const user = await prisma.user.create({
    data: {
      name: body.name,
      email: body.email,
      passwordHash: await bcrypt.hash(body.password, 10),
      role: body.role,
      organizationId: paramValue(req.params.organizationId),
    },
    select: publicUserSelect,
  });
  res.status(201).json({ message: "User created", user });
};

export const listUsers = async (req: Request, res: Response) => {
  const organizationId = paramValue(req.params.organizationId);
  const pagination = parsePagination(req.query);
  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      where: { organizationId },
      select: publicUserSelect,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: pagination.skip,
      take: pagination.limit,
    }),
    prisma.user.count({ where: { organizationId } }),
  ]);
  res.json(paginated(users, total, pagination));
};

export const updateUser = async (req: Request, res: Response) => {
  const body = req.body as UpdateUserBody;
  const organizationId = paramValue(req.params.organizationId);
  const userId = paramValue(req.params.userId);

  const user = await prisma.$transaction(async (tx) => {
    // Serialize per organization so two concurrent demotions cannot both
    // pass the last-admin check below and leave the org with no admin.
    await lockOrganizationAdvisory(tx, organizationId);

    const existing = await tx.user.findFirst({
      where: { id: userId, organizationId },
    });
    if (!existing) throw new HttpError(404, "User not found");

    if (userId === req.user?.id && body.isActive === false) {
      throw new HttpError(400, "You cannot deactivate your own account");
    }

    const losesAdminStanding =
      existing.role === "ADMIN" &&
      existing.isActive &&
      ((body.role !== undefined && body.role !== "ADMIN") || body.isActive === false);
    if (losesAdminStanding) {
      const otherAdmins = await tx.user.count({
        where: { organizationId, role: "ADMIN", isActive: true, id: { not: userId } },
      });
      if (otherAdmins === 0) {
        throw new HttpError(409, "Cannot demote or deactivate the last active admin");
      }
    }

    return tx.user.update({
      where: { id: userId },
      data: {
        ...(body.role !== undefined ? { role: body.role } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
      select: publicUserSelect,
    });
  });
  res.json({ message: "User updated", user });
};
