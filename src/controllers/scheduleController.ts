import type { ScheduleStatus } from "@prisma/client";
import type { Request, Response } from "express";

import { prisma } from "../config/prisma";
import { HttpError } from "../middleware/errorHandler";
import { paramValue } from "../utils/params";
import type { GenerateScheduleBody } from "../validation/schemas";

type AssignmentInput = {
  organizationId: string;
  employeeId: string;
  week: number;
  status: ScheduleStatus;
};

export const generateMonthlySchedule = async (req: Request, res: Response) => {
  const organizationId = paramValue(req.params.organizationId);
  const { restPerWeek } = req.body as GenerateScheduleBody;

  const employees = await prisma.employee.findMany({
    where: { organizationId },
  });

  if (!employees.length) {
    throw new HttpError(404, "No employees found");
  }

  const restWeeks: Record<number, string[]> = {};
  const assignments: Record<number, AssignmentInput[]> = {};

  for (const emp of employees) {
    let week = 1;
    let retries = 0;
    do {
      week = Math.floor(Math.random() * 4) + 1;
      restWeeks[week] = restWeeks[week] ?? [];
      retries++;
    } while (restWeeks[week].length >= restPerWeek && retries < 10);

    restWeeks[week].push(emp.id);

    for (let w = 1; w <= 4; w++) {
      assignments[w] = assignments[w] ?? [];
      assignments[w].push({
        organizationId,
        employeeId: emp.id,
        week: w,
        status: w === week ? "rest" : "work",
      });
    }
  }

  const flatSchedules = Object.values(assignments).flat();

  // Replace the organization's schedule atomically.
  await prisma.$transaction([
    prisma.schedule.deleteMany({ where: { organizationId } }),
    prisma.schedule.createMany({ data: flatSchedules }),
  ]);

  const fullSchedule = await prisma.schedule.findMany({
    where: { organizationId },
    include: {
      employee: {
        select: {
          name: true,
          role: { select: { name: true } },
        },
      },
    },
  });

  const formatted = fullSchedule.map((entry) => ({
    id: entry.id,
    employeeId: entry.employeeId,
    employeeName: entry.employee?.name ?? "N/A",
    employeeRole: entry.employee?.role?.name ?? "N/A",
    status: entry.status,
    week: entry.week,
  }));

  res.status(201).json({
    message: "Monthly schedule created",
    schedule: formatted,
  });
};
