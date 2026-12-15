import { describe, expect, it } from "vitest";

import {
  buildSchedule,
  type EngineEmployee,
  type EngineResult,
} from "../../src/services/schedulingEngine.js";

let seq = 0;

function emp(overrides: Partial<EngineEmployee> = {}): EngineEmployee {
  seq += 1;
  return {
    id: `emp-${seq}`,
    roleId: null,
    createdAt: new Date(Date.UTC(2027, 0, 1, 0, 0, seq)).toISOString(),
    priorLoad: 0,
    stretchSeed: 0,
    unavailable: [],
    ...overrides,
  };
}

function workCount(result: EngineResult, employeeId: string): number {
  return result.assignments.filter((a) => a.employeeId === employeeId && a.status === "work")
    .length;
}

function statusOn(result: EngineResult, employeeId: string, dayOffset: number): string {
  return (
    result.assignments.find((a) => a.employeeId === employeeId && a.dayOffset === dayOffset)
      ?.status ?? "missing"
  );
}

function restsInRange(result: EngineResult, employeeId: string, from: number, to: number): number {
  return result.assignments.filter(
    (a) =>
      a.employeeId === employeeId &&
      a.dayOffset >= from &&
      a.dayOffset <= to &&
      a.status === "rest",
  ).length;
}

describe("schedulingEngine", () => {
  it("is deterministic and meets per-role daily minimums", () => {
    const employees = [
      emp({ id: "mgr-a", roleId: "r-mgr" }),
      emp({ id: "mgr-b", roleId: "r-mgr" }),
      emp({ id: "wrk-a", roleId: "r-wrk" }),
      emp({ id: "wrk-b", roleId: "r-wrk" }),
    ];
    const roles = [
      { id: "r-mgr", minPerDay: 1 },
      { id: "r-wrk", minPerDay: 1 },
    ];
    const options = { days: 14, minRestDaysPerWeek: 1, maxConsecutiveWorkDays: 6 };

    const first = buildSchedule(employees, roles, options);
    const second = buildSchedule(employees, roles, options);

    expect(second).toEqual(first);
    expect(first.unfilled).toEqual([]);
    expect(first.assignments).toHaveLength(4 * 14);

    for (let day = 0; day < 14; day++) {
      for (const roleId of ["r-mgr", "r-wrk"]) {
        const working = first.assignments.filter(
          (a) => a.dayOffset === day && a.roleId === roleId && a.status === "work",
        );
        expect(working.length).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("never assigns work on unavailable days and reports sole-cover gaps", () => {
    const solo = emp({
      id: "solo",
      roleId: "r-mgr",
      unavailable: [{ startOffset: 0, endOffset: 6 }],
    });
    const result = buildSchedule([solo], [{ id: "r-mgr", minPerDay: 1 }], {
      days: 7,
      minRestDaysPerWeek: 1,
      maxConsecutiveWorkDays: 6,
    });

    expect(workCount(result, "solo")).toBe(0);
    expect(result.unfilled).toHaveLength(7);
    expect(result.unfilled[0]).toEqual({
      dayOffset: 0,
      roleId: "r-mgr",
      missing: 1,
    });
  });

  it("guarantees minimum rest per 7-day block and balances load", () => {
    const employees = [emp(), emp(), emp()];
    const result = buildSchedule(employees, [], {
      days: 14,
      minRestDaysPerWeek: 1,
      maxConsecutiveWorkDays: 6,
    });

    const counts = employees.map((e) => workCount(result, e.id));
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(28);

    for (const e of employees) {
      expect(restsInRange(result, e.id, 0, 6)).toBeGreaterThanOrEqual(1);
      expect(restsInRange(result, e.id, 7, 13)).toBeGreaterThanOrEqual(1);
    }
  });

  it("enforces the consecutive-work cap", () => {
    const only = emp({ id: "only" });
    const result = buildSchedule([only], [], {
      days: 10,
      minRestDaysPerWeek: 0,
      maxConsecutiveWorkDays: 3,
    });

    expect(workCount(result, "only")).toBe(8);
    expect(statusOn(result, "only", 3)).toBe("rest");
    expect(statusOn(result, "only", 7)).toBe("rest");
  });

  it("seeds fairness from prior-period load (continuity)", () => {
    const veteran = emp({ id: "veteran", priorLoad: 20 });
    const freshA = emp({ id: "fresh-a" });
    const freshB = emp({ id: "fresh-b" });
    const result = buildSchedule([veteran, freshA, freshB], [], {
      days: 7,
      minRestDaysPerWeek: 1,
      maxConsecutiveWorkDays: 6,
    });

    // Heavily loaded last period → rested first and works least this period.
    expect(statusOn(result, "veteran", 0)).toBe("rest");
    expect(workCount(result, "veteran")).toBeLessThan(workCount(result, "fresh-a"));
  });

  it("reports missing coverage counts when a role is understaffed", () => {
    const only = emp({ id: "only", roleId: "r-mgr" });
    const result = buildSchedule([only], [{ id: "r-mgr", minPerDay: 2 }], {
      days: 3,
      minRestDaysPerWeek: 0,
      maxConsecutiveWorkDays: 6,
    });

    expect(result.unfilled).toHaveLength(3);
    expect(result.unfilled.every((u) => u.missing === 1)).toBe(true);
  });
});
