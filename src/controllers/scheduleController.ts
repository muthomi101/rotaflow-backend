import type { ScheduleStatus } from "@prisma/client";
import type { Request, Response } from "express";

import { prisma } from "../config/prisma";

type AssignmentInput = {
  employerId: string;
  employeeId: string;
  week: number;
  status: ScheduleStatus;
};

export const generateMonthlySchedule = async (req: Request, res: Response) => {
  const { employerId, restPerWeek } = req.body as {
    employerId?: string;
    restPerWeek?: number;
  };

  try {
    const employees = await prisma.employee.findMany({
      where: { employerId },
    });

    if (!employees.length) {
      return res.status(404).json({ message: "No employees found" });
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
      } while (restWeeks[week].length >= (restPerWeek as number) && retries < 10);

      restWeeks[week].push(emp.id);

      for (let w = 1; w <= 4; w++) {
        assignments[w] = assignments[w] ?? [];
        assignments[w].push({
          employerId: employerId as string,
          employeeId: emp.id,
          week: w,
          status: w === week ? "rest" : "work",
        });
      }
    }

    const flatSchedules = Object.values(assignments).flat();

    // Replace the employer's schedule atomically (previously a non-transactional
    // destroy-then-create that could leave no schedule behind on failure).
    await prisma.$transaction([
      prisma.schedule.deleteMany({ where: { employerId } }),
      prisma.schedule.createMany({ data: flatSchedules }),
    ]);

    const fullSchedule = await prisma.schedule.findMany({
      where: { employerId },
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
  } catch (error) {
    console.error("Error creating schedule:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};
