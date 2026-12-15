import type { Request, Response } from "express";

import { prisma } from "../config/prisma";
import { paramValue } from "../utils/params";

const employeeInclude = {
  role: { select: { id: true, name: true, description: true } },
} as const;

export const createEmployee = async (req: Request, res: Response) => {
  try {
    const employerId = paramValue(req.params.employerId);
    const { name, nationalId, phoneNumber, email, roleId } = req.body as {
      name?: string;
      nationalId?: string;
      phoneNumber?: string;
      email?: string;
      roleId?: string;
    };

    const employer = await prisma.employer.findUnique({
      where: { id: employerId },
    });
    if (!employer) return res.status(404).json({ message: "Employer not found" });

    if (roleId) {
      const foundRole = await prisma.role.findFirst({
        where: { id: roleId, employerId },
      });
      if (!foundRole) {
        return res.status(400).json({ message: "Role not found for this employer" });
      }
    }

    const employee = await prisma.employee.create({
      data: {
        name: name as string,
        nationalId: nationalId as string,
        phoneNumber,
        email,
        employerId,
        roleId,
      },
      include: employeeInclude,
    });

    res.status(201).json({ message: "Employee created", employee });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
};

export const getEmployees = async (req: Request, res: Response) => {
  try {
    const employerId = paramValue(req.params.employerId);
    const employer = await prisma.employer.findUnique({
      where: { id: employerId },
    });
    if (!employer) return res.status(404).json({ message: "Employer not found" });

    const employees = await prisma.employee.findMany({
      where: { employerId },
      include: employeeInclude,
    });

    res.json(employees);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
};

export const getEmployeeById = async (req: Request, res: Response) => {
  try {
    const employerId = paramValue(req.params.employerId);
    const id = paramValue(req.params.id);
    const employer = await prisma.employer.findUnique({
      where: { id: employerId },
    });
    if (!employer) return res.status(404).json({ message: "Employer not found" });

    const employee = await prisma.employee.findFirst({
      where: { id, employerId },
      include: employeeInclude,
    });

    if (!employee) return res.status(404).json({ message: "Employee not found" });

    res.json(employee);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
};

export const updateEmployee = async (req: Request, res: Response) => {
  try {
    const employerId = paramValue(req.params.employerId);
    const id = paramValue(req.params.id);
    const { roleId, name, nationalId, phoneNumber, email } = req.body as {
      roleId?: string;
      name?: string;
      nationalId?: string;
      phoneNumber?: string;
      email?: string;
    };

    const employee = await prisma.employee.findFirst({
      where: { id, employerId },
    });
    if (!employee) return res.status(404).json({ message: "Employee not found" });

    if (roleId) {
      const foundRole = await prisma.role.findFirst({
        where: { id: roleId, employerId },
      });

      if (!foundRole) {
        return res.status(400).json({ message: "Role not found for this employer" });
      }
    }

    const updated = await prisma.employee.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(nationalId !== undefined ? { nationalId } : {}),
        ...(phoneNumber !== undefined ? { phoneNumber } : {}),
        ...(email !== undefined ? { email } : {}),
        ...(roleId !== undefined ? { roleId } : {}),
      },
      include: employeeInclude,
    });

    res.json({ message: "Employee updated", employee: updated });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
};

export const deleteEmployee = async (req: Request, res: Response) => {
  try {
    const employerId = paramValue(req.params.employerId);
    const id = paramValue(req.params.id);

    const employee = await prisma.employee.findFirst({
      where: { id, employerId },
    });
    if (!employee) {
      return res.status(404).json({ message: "Employee not found" });
    }

    await prisma.$transaction([
      prisma.schedule.deleteMany({ where: { employeeId: id } }),
      prisma.employee.delete({ where: { id } }),
    ]);

    res.status(200).json({ message: "Employee deleted" });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: (error as Error).message });
  }
};
