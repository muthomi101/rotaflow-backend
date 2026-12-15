import type { Request, Response } from "express";

import { prisma } from "../config/prisma";
import { paramValue } from "../utils/params";

// Create a new role for an employer
export const createRole = async (req: Request, res: Response) => {
  try {
    const { name, description } = req.body as {
      name?: string;
      description?: string;
    };
    const employerId = paramValue(req.params.employerId);

    const existingRole = await prisma.role.findFirst({
      where: { name, employerId },
    });
    if (existingRole) {
      return res.status(400).json({ message: "Role already exists" });
    }

    const role = await prisma.role.create({
      data: { name: name as string, description, employerId },
    });
    res.status(201).json({ message: "Role created", role });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: (error as Error).message });
  }
};

// Get all roles for an employer
export const getRoles = async (req: Request, res: Response) => {
  try {
    const employerId = paramValue(req.params.employerId);
    const roles = await prisma.role.findMany({ where: { employerId } });
    res.status(200).json(roles);
  } catch (error) {
    res.status(500).json({ message: "Server error", error: (error as Error).message });
  }
};

// Get a single role by id
export const getRoleById = async (req: Request, res: Response) => {
  try {
    const employerId = paramValue(req.params.employerId);
    const id = paramValue(req.params.id);
    const role = await prisma.role.findFirst({ where: { id, employerId } });
    if (!role) {
      return res.status(404).json({ message: "Role not found" });
    }
    res.status(200).json(role);
  } catch (error) {
    res.status(500).json({ message: "Server error", error: (error as Error).message });
  }
};

// Update a role by id
export const updateRole = async (req: Request, res: Response) => {
  try {
    const employerId = paramValue(req.params.employerId);
    const id = paramValue(req.params.id);
    const { name, description } = req.body as {
      name?: string;
      description?: string;
    };

    const role = await prisma.role.findFirst({ where: { id, employerId } });
    if (!role) {
      return res.status(404).json({ message: "Role not found" });
    }

    const updated = await prisma.role.update({
      where: { id },
      data: {
        name: name ?? role.name,
        description: description ?? role.description,
      },
    });

    res.status(200).json({ message: "Role updated", role: updated });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: (error as Error).message });
  }
};

// Delete a role by id
export const deleteRole = async (req: Request, res: Response) => {
  try {
    const employerId = paramValue(req.params.employerId);
    const id = paramValue(req.params.id);

    const role = await prisma.role.findFirst({ where: { id, employerId } });
    if (!role) {
      return res.status(404).json({ message: "Role not found" });
    }

    await prisma.role.delete({ where: { id } });
    res.status(200).json({ message: "Role deleted" });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: (error as Error).message });
  }
};
