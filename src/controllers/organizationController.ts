import type { Request, Response } from "express";

import { prisma } from "../config/prisma";
import { HttpError } from "../middleware/errorHandler";
import { paramValue } from "../utils/params";
import type { UpdateOrganizationBody } from "../validation/schemas";

export const getOrganization = async (req: Request, res: Response) => {
  const organization = await prisma.organization.findUnique({
    where: { id: paramValue(req.params.organizationId) },
  });
  if (!organization) throw new HttpError(404, "Organization not found");
  res.json(organization);
};

export const updateOrganization = async (req: Request, res: Response) => {
  const body = req.body as UpdateOrganizationBody;
  const organization = await prisma.organization.update({
    where: { id: paramValue(req.params.organizationId) },
    data: {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.departmentName !== undefined ? { departmentName: body.departmentName } : {}),
      ...(body.phoneNumber !== undefined ? { phoneNumber: body.phoneNumber } : {}),
      ...(body.email !== undefined ? { email: body.email } : {}),
    },
  });
  res.json({ message: "Organization updated successfully", organization });
};

export const deleteOrganization = async (req: Request, res: Response) => {
  await prisma.organization.delete({
    where: { id: paramValue(req.params.organizationId) },
  });
  res.json({ message: "Organization deleted" });
};
