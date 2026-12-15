import bcrypt from "bcryptjs";
import type { Request, Response } from "express";

import { prisma } from "../config/prisma";
import { HttpError } from "../middleware/errorHandler";
import { publicUserSelect } from "../services/authService";
import { paramValue } from "../utils/params";
import type { CreateUserBody, UpdateUserBody } from "../validation/schemas";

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
  const users = await prisma.user.findMany({
    where: { organizationId: paramValue(req.params.organizationId) },
    select: publicUserSelect,
    orderBy: { createdAt: "asc" },
  });
  res.json(users);
};

export const updateUser = async (req: Request, res: Response) => {
  const body = req.body as UpdateUserBody;
  const organizationId = paramValue(req.params.organizationId);
  const userId = paramValue(req.params.userId);

  const existing = await prisma.user.findFirst({
    where: { id: userId, organizationId },
  });
  if (!existing) throw new HttpError(404, "User not found");

  if (userId === req.user?.id && body.isActive === false) {
    throw new HttpError(400, "You cannot deactivate your own account");
  }

  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(body.role !== undefined ? { role: body.role } : {}),
      ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
    },
    select: publicUserSelect,
  });
  res.json({ message: "User updated", user });
};
