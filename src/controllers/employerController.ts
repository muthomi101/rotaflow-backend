import bcrypt from "bcryptjs";
import type { Request, Response } from "express";
import jwt from "jsonwebtoken";

import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { paramValue } from "../utils/params";

const JWT_SECRET = env.JWT_SECRET;

const publicEmployerSelect = {
  id: true,
  name: true,
  nationalId: true,
  phoneNumber: true,
  email: true,
  organizationName: true,
  departmentName: true,
  createdAt: true,
  updatedAt: true,
} as const;

// Register employer
export const createEmployer = async (req: Request, res: Response) => {
  try {
    const { name, nationalId, phoneNumber, email, organizationName, departmentName, password } =
      req.body as {
        name?: string;
        nationalId?: string;
        phoneNumber?: string;
        email?: string;
        organizationName?: string;
        departmentName?: string;
        password?: string;
      };

    if (!name || !nationalId || !phoneNumber || !organizationName || !departmentName || !password) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const existing = await prisma.employer.findUnique({ where: { nationalId } });
    if (existing)
      return res.status(409).json({
        message: "Employer with this National ID already exists",
      });

    const hashedPassword = await bcrypt.hash(password, 10);

    const employer = await prisma.employer.create({
      data: {
        name,
        nationalId,
        phoneNumber,
        email,
        organizationName,
        departmentName,
        password: hashedPassword,
      },
    });

    const token = jwt.sign({ employerId: employer.id }, JWT_SECRET, {
      expiresIn: "1d",
    });

    return res.status(201).json({
      token,
      id: employer.id,
      name: employer.name,
      nationalId: employer.nationalId,
      phoneNumber: employer.phoneNumber,
      email: employer.email,
      organizationName: employer.organizationName,
      departmentName: employer.departmentName,
    });
  } catch (error) {
    console.error("Error creating employer:", error);
    res.status(500).json({ message: "Server error" });
  }
};

// Login employer
export const loginEmployer = async (req: Request, res: Response) => {
  try {
    const { nationalId, password } = req.body as {
      nationalId?: string;
      password?: string;
    };

    if (!nationalId || !password) {
      return res.status(400).json({ message: "Missing National ID or password" });
    }

    const employer = await prisma.employer.findUnique({
      where: { nationalId },
    });
    if (!employer) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const passwordMatch = await bcrypt.compare(password, employer.password);
    if (!passwordMatch) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const token = jwt.sign({ id: employer.id, nationalId: employer.nationalId }, JWT_SECRET, {
      expiresIn: "8h",
    });

    return res.status(200).json({
      message: "Employer logged in successfully",
      employerId: employer.id,
      token,
    });
  } catch (error) {
    console.error("Error logging in employer:", error);
    res.status(500).json({ message: "Server error" });
  }
};

// Get all employers
export const getAllEmployers = async (_req: Request, res: Response) => {
  try {
    const employers = await prisma.employer.findMany({
      select: publicEmployerSelect,
    });
    res.json(employers);
  } catch {
    res.status(500).json({ message: "Server error" });
  }
};

// Get employer by ID
export const getEmployerById = async (req: Request, res: Response) => {
  try {
    const employer = await prisma.employer.findUnique({
      where: { id: paramValue(req.params.id) },
      select: publicEmployerSelect,
    });
    if (!employer) return res.status(404).json({ message: "Employer not found" });
    res.json(employer);
  } catch {
    res.status(500).json({ message: "Server error" });
  }
};

// Update employer
export const updateEmployer = async (req: Request, res: Response) => {
  try {
    const id = paramValue(req.params.id);
    const { name, phoneNumber, email, organizationName, departmentName, password } = req.body as {
      name?: string;
      phoneNumber?: string;
      email?: string;
      organizationName?: string;
      departmentName?: string;
      password?: string;
    };

    const employer = await prisma.employer.findUnique({ where: { id } });
    if (!employer) return res.status(404).json({ message: "Employer not found" });

    await prisma.employer.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(phoneNumber !== undefined ? { phoneNumber } : {}),
        ...(email !== undefined ? { email } : {}),
        ...(organizationName !== undefined ? { organizationName } : {}),
        ...(departmentName !== undefined ? { departmentName } : {}),
        ...(password !== undefined ? { password: await bcrypt.hash(password, 10) } : {}),
      },
    });
    res.json({ message: "Employer updated successfully" });
  } catch {
    res.status(500).json({ message: "Server error" });
  }
};

// Delete employer
export const deleteEmployer = async (req: Request, res: Response) => {
  try {
    const employer = await prisma.employer.findUnique({
      where: { id: paramValue(req.params.id) },
    });
    if (!employer) return res.status(404).json({ message: "Employer not found" });

    await prisma.employer.delete({ where: { id: paramValue(req.params.id) } });
    res.json({ message: "Employer deleted" });
  } catch {
    res.status(500).json({ message: "Server error" });
  }
};
