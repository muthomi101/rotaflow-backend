/**
 * Deterministic schedule generation engine (pure — no I/O, no clocks, no
 * randomness: same inputs always produce the same assignments).
 *
 * Model: one WORK/REST row per employee per day over a period of `days`
 * consecutive days (day offsets 0..days-1). Each day:
 *   1. employees who must rest are excluded (unavailable/leave, hitting the
 *      consecutive-work cap, or forced by the minimum-rest-per-7-day-block
 *      rule: when the rests still needed equal the days left in the block,
 *      every remaining day is a rest day);
 *   2. each role's `minPerDay` coverage is filled first, least-loaded first;
 *      shortfalls are reported as `unfilled` (the caller turns them into a
 *      422 — partial schedules are never persisted);
 *   3. remaining slots up to a fair daily target are filled least-loaded
 *      first. Sorting is by effective load (prior-period work + this
 *      period's work), then createdAt, then id — always stable.
 *
 * Continuity across periods comes from `priorLoad` (work days in the
 * lookback window before the period) and `stretchSeed` (consecutive work
 * days ending the day before the period), both supplied by the caller.
 */

export type EngineStatus = "work" | "rest";

export interface EngineEmployee {
  id: string;
  roleId: string | null;
  /** ISO timestamp, used only as a deterministic tie-breaker. */
  createdAt: string;
  /** Work days in the lookback window before the period (continuity). */
  priorLoad: number;
  /** Consecutive work days ending the day before the period. */
  stretchSeed: number;
  /** Leave/unavailable ranges as day offsets within the period (clipped). */
  unavailable: Array<{ startOffset: number; endOffset: number }>;
}

export interface EngineRole {
  id: string;
  minPerDay: number;
}

export interface EngineOptions {
  days: number;
  /** Minimum rest days per 7-day block (blocks align to the period start). */
  minRestDaysPerWeek: number;
  /** Maximum consecutive work days before a rest day is forced. */
  maxConsecutiveWorkDays: number;
}

export interface EngineAssignment {
  employeeId: string;
  roleId: string | null;
  dayOffset: number;
  status: EngineStatus;
}

export interface UnfilledCoverage {
  dayOffset: number;
  roleId: string;
  missing: number;
}

export interface EngineResult {
  assignments: EngineAssignment[];
  unfilled: UnfilledCoverage[];
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function buildSchedule(
  employees: EngineEmployee[],
  roles: EngineRole[],
  options: EngineOptions,
): EngineResult {
  const { days, minRestDaysPerWeek, maxConsecutiveWorkDays } = options;

  const ordered = [...employees].sort(
    (a, b) => compareStrings(a.createdAt, b.createdAt) || compareStrings(a.id, b.id),
  );
  const sortedRoles = [...roles].sort((a, b) => compareStrings(a.id, b.id));

  // Pre-compute unavailable day sets and each employee's rest quota
  // (~minRestDaysPerWeek per 7 days). The daily staffing target is the
  // average number of employees available to work, rounded down so rest
  // days spread across days instead of bunching on forced-rest days.
  const unavailableDays = new Map<string, Set<number>>();
  let totalCapacity = 0;
  for (const emp of ordered) {
    const set = new Set<number>();
    for (const range of emp.unavailable) {
      for (let d = range.startOffset; d <= range.endOffset; d++) set.add(d);
    }
    unavailableDays.set(emp.id, set);
    const quota = Math.round((days * minRestDaysPerWeek) / 7);
    totalCapacity += days - Math.max(quota, set.size);
  }
  const dailyTarget =
    ordered.length === 0
      ? 0
      : Math.min(ordered.length, Math.max(0, Math.floor(totalCapacity / days)));

  // Rests required in the 7-day block starting at `blockStart`. A trailing
  // partial block shorter than 5 days carries no minimum (the consecutive
  // cap still protects it); longer partial blocks keep the full minimum.
  const blockNeeded = (blockStart: number): number => {
    const len = Math.min(7, days - blockStart);
    if (len >= 5) return Math.min(minRestDaysPerWeek, len);
    return 0;
  };

  const load = new Map<string, number>(ordered.map((emp) => [emp.id, emp.priorLoad]));
  const stretch = new Map<string, number>(ordered.map((emp) => [emp.id, emp.stretchSeed]));
  const restsInBlock = new Map<string, number>(ordered.map((emp) => [emp.id, 0]));

  const byLoad = (a: EngineEmployee, b: EngineEmployee): number =>
    (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) ||
    compareStrings(a.createdAt, b.createdAt) ||
    compareStrings(a.id, b.id);

  const assignments: EngineAssignment[] = [];
  const unfilled: UnfilledCoverage[] = [];

  for (let day = 0; day < days; day++) {
    const blockStart = Math.floor(day / 7) * 7;
    if (day % 7 === 0) {
      for (const emp of ordered) restsInBlock.set(emp.id, 0);
    }
    const needed = blockNeeded(blockStart);
    const blockEndExclusive = Math.min(blockStart + 7, days);

    const mustRest = (emp: EngineEmployee): boolean => {
      if (unavailableDays.get(emp.id)?.has(day)) return true;
      if ((stretch.get(emp.id) ?? 0) >= maxConsecutiveWorkDays) return true;
      const stillNeeded = needed - (restsInBlock.get(emp.id) ?? 0);
      const remainingInBlock = blockEndExclusive - day;
      return stillNeeded > 0 && stillNeeded >= remainingInBlock;
    };

    const eligible = ordered.filter((emp) => !mustRest(emp));

    // 1) Coverage minimums per role.
    const working = new Set<string>();
    for (const role of sortedRoles) {
      if (role.minPerDay <= 0) continue;
      const pool = eligible
        .filter((emp) => emp.roleId === role.id && !working.has(emp.id))
        .sort(byLoad);
      const take = Math.min(role.minPerDay, pool.length);
      for (let i = 0; i < take; i++) working.add(pool[i].id);
      if (take < role.minPerDay) {
        unfilled.push({
          dayOffset: day,
          roleId: role.id,
          missing: role.minPerDay - take,
        });
      }
    }

    // 2) Fill up to the fair daily target, least-loaded first.
    if (working.size < dailyTarget) {
      const rest = eligible.filter((emp) => !working.has(emp.id)).sort(byLoad);
      for (const emp of rest) {
        if (working.size >= dailyTarget) break;
        working.add(emp.id);
      }
    }

    for (const emp of ordered) {
      const isWork = working.has(emp.id);
      assignments.push({
        employeeId: emp.id,
        roleId: emp.roleId,
        dayOffset: day,
        status: isWork ? "work" : "rest",
      });
      if (isWork) {
        load.set(emp.id, (load.get(emp.id) ?? 0) + 1);
        stretch.set(emp.id, (stretch.get(emp.id) ?? 0) + 1);
      } else {
        stretch.set(emp.id, 0);
        restsInBlock.set(emp.id, (restsInBlock.get(emp.id) ?? 0) + 1);
      }
    }
  }

  return { assignments, unfilled };
}
