import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app.js";
import { prisma } from "../../src/config/prisma.js";
import { bearer, registerOrg, type RegisteredOrg } from "../helpers.js";

/**
 * Integration suite: schedule periods, deterministic generation, coverage
 * minimums, availability, and the publish lock against real PostgreSQL.
 * Skipped when TEST_DATABASE_URL is not set.
 */
const hasTestDb = Boolean(process.env.TEST_DATABASE_URL);

interface AssignmentRow {
  employeeId: string;
  employeeName: string;
  employeeRole: string | null;
  date: string;
  status: string;
}

async function createRole(
  app: ReturnType<typeof createApp>,
  org: RegisteredOrg,
  name: string,
  minPerDay?: number,
) {
  const res = await request(app)
    .post(`/api/organizations/${org.organizationId}/roles`)
    .set(bearer(org.token))
    .send(minPerDay === undefined ? { name } : { name, minPerDay });
  expect(res.status).toBe(201);
  return res.body.role as { id: string; minPerDay: number };
}

async function createEmployee(
  app: ReturnType<typeof createApp>,
  org: RegisteredOrg,
  name: string,
  nationalId: string,
  roleId?: string,
) {
  const res = await request(app)
    .post(`/api/organizations/${org.organizationId}/employees`)
    .set(bearer(org.token))
    .send(roleId === undefined ? { name, nationalId } : { name, nationalId, roleId });
  expect(res.status).toBe(201);
  return res.body.employee as { id: string };
}

async function createPeriod(
  app: ReturnType<typeof createApp>,
  org: RegisteredOrg,
  startDate: string,
  endDate: string,
) {
  const res = await request(app)
    .post(`/api/organizations/${org.organizationId}/schedule-periods`)
    .set(bearer(org.token))
    .send({ name: `${startDate} to ${endDate}`, startDate, endDate });
  expect(res.status).toBe(201);
  return res.body.period as { id: string; status: string };
}

async function setupStaffedOrg(app: ReturnType<typeof createApp>) {
  const org = await registerOrg(app);
  const managerRole = await createRole(app, org, "Manager", 1);
  const workerRole = await createRole(app, org, "Worker", 1);
  const managerOne = await createEmployee(app, org, "Mary Manager", "55550001", managerRole.id);
  await createEmployee(app, org, "Mike Manager", "55550002", managerRole.id);
  const workerOne = await createEmployee(app, org, "Wendy Worker", "55550003", workerRole.id);
  await createEmployee(app, org, "Walter Worker", "55550004", workerRole.id);
  return { org, managerRole, workerRole, managerOne, workerOne };
}

function periodUrl(org: RegisteredOrg, periodId: string, suffix = ""): string {
  return `/api/organizations/${org.organizationId}/schedule-periods/${periodId}${suffix}`;
}

async function generatePeriod(
  app: ReturnType<typeof createApp>,
  org: RegisteredOrg,
  periodId: string,
) {
  const res = await request(app)
    .post(periodUrl(org, periodId, "/generate"))
    .set(bearer(org.token))
    .send({});
  expect(res.status).toBe(201);
  return res;
}

describe.skipIf(!hasTestDb)("scheduling periods + generation", () => {
  const app = createApp();

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "schedules", "schedule_periods", "employee_availabilities", "employees", "roles", "users", "organizations" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("generates dated assignments honoring coverage, leave and rest rules; publish locks the period", async () => {
    const org = await registerOrg(app);
    const managerRole = await createRole(app, org, "Manager", 1);
    const workerRole = await createRole(app, org, "Worker");
    expect(workerRole.minPerDay).toBe(1); // schema/controller default

    const managerOne = await createEmployee(app, org, "Mary Manager", "11110001", managerRole.id);
    await createEmployee(app, org, "Mike Manager", "11110002", managerRole.id);
    await createEmployee(app, org, "Wendy Worker", "11110003", workerRole.id);
    await createEmployee(app, org, "Walter Worker", "11110004", workerRole.id);

    const leave = await request(app)
      .post(`/api/organizations/${org.organizationId}/employees/${managerOne.id}/availabilities`)
      .set(bearer(org.token))
      .send({
        startDate: "2027-01-03",
        endDate: "2027-01-05",
        reason: "Annual leave",
      });
    expect(leave.status).toBe(201);

    const period = await createPeriod(app, org, "2027-01-01", "2027-01-14");
    expect(period.status).toBe("DRAFT");

    const generated = await request(app)
      .post(`/api/organizations/${org.organizationId}/schedule-periods/${period.id}/generate`)
      .set(bearer(org.token))
      .send({});
    expect(generated.status).toBe(201);
    expect(generated.body.assignmentsCreated).toBe(56);

    const assignmentsRes = await request(app)
      .get(
        `/api/organizations/${org.organizationId}/schedule-periods/${period.id}/assignments?limit=200`,
      )
      .set(bearer(org.token));
    expect(assignmentsRes.status).toBe(200);
    const assignments = assignmentsRes.body.data as AssignmentRow[];
    expect(assignmentsRes.body.total).toBe(56);
    expect(assignments).toHaveLength(56);

    // Coverage: every day has ≥1 Manager and ≥1 Worker working.
    for (let day = 1; day <= 14; day++) {
      const date = `2027-01-${String(day).padStart(2, "0")}`;
      const managers = assignments.filter(
        (a) => a.date === date && a.employeeRole === "Manager" && a.status === "work",
      );
      const workers = assignments.filter(
        (a) => a.date === date && a.employeeRole === "Worker" && a.status === "work",
      );
      expect(managers.length).toBeGreaterThanOrEqual(1);
      expect(workers.length).toBeGreaterThanOrEqual(1);
    }

    // Leave is never assigned work.
    for (const date of ["2027-01-03", "2027-01-04", "2027-01-05"]) {
      const row = assignments.find((a) => a.employeeId === managerOne.id && a.date === date);
      expect(row?.status).toBe("rest");
    }

    // Everyone gets at least one rest day in the first 7-day block.
    for (const employeeId of new Set(assignments.map((a) => a.employeeId))) {
      const rests = assignments.filter(
        (a) =>
          a.employeeId === employeeId &&
          a.date >= "2027-01-01" &&
          a.date <= "2027-01-07" &&
          a.status === "rest",
      );
      expect(rests.length).toBeGreaterThanOrEqual(1);
    }

    // Regeneration is deterministic (the old Math.random roster never was).
    const signature = (rows: AssignmentRow[]) =>
      rows
        .map((a) => `${a.employeeId}|${a.date}|${a.status}`)
        .sort()
        .join("\n");
    const before = signature(assignments);

    const regenerated = await request(app)
      .post(`/api/organizations/${org.organizationId}/schedule-periods/${period.id}/generate`)
      .set(bearer(org.token))
      .send({});
    expect(regenerated.status).toBe(201);

    const afterRes = await request(app)
      .get(
        `/api/organizations/${org.organizationId}/schedule-periods/${period.id}/assignments?limit=200`,
      )
      .set(bearer(org.token));
    expect(signature(afterRes.body.data as AssignmentRow[])).toBe(before);

    // Date-range filtering works and clips to the period.
    const filtered = await request(app)
      .get(
        `/api/organizations/${org.organizationId}/schedule-periods/${period.id}/assignments?from=2027-01-08&to=2027-01-14&limit=200`,
      )
      .set(bearer(org.token));
    expect(filtered.status).toBe(200);
    expect(filtered.body.data).toHaveLength(28);
    expect(filtered.body.total).toBe(28);

    const malformed = await request(app)
      .get(
        `/api/organizations/${org.organizationId}/schedule-periods/${period.id}/assignments?from=not-a-date`,
      )
      .set(bearer(org.token));
    expect(malformed.status).toBe(400);

    // Publishing locks the period.
    const published = await request(app)
      .post(`/api/organizations/${org.organizationId}/schedule-periods/${period.id}/publish`)
      .set(bearer(org.token))
      .send({});
    expect(published.status).toBe(200);
    expect(published.body.period.status).toBe("PUBLISHED");

    const regeneratePublished = await request(app)
      .post(`/api/organizations/${org.organizationId}/schedule-periods/${period.id}/generate`)
      .set(bearer(org.token))
      .send({});
    expect(regeneratePublished.status).toBe(409);

    const patchPublished = await request(app)
      .patch(`/api/organizations/${org.organizationId}/schedule-periods/${period.id}`)
      .set(bearer(org.token))
      .send({ name: "Too late" });
    expect(patchPublished.status).toBe(409);
  });

  it("returns 422 with per-day details when coverage cannot be met, persisting nothing", async () => {
    const org = await registerOrg(app);
    const role = await createRole(app, org, "Manager", 1);
    const only = await createEmployee(app, org, "Solo Manager", "22220001", role.id);

    const leave = await request(app)
      .post(`/api/organizations/${org.organizationId}/employees/${only.id}/availabilities`)
      .set(bearer(org.token))
      .send({ startDate: "2027-02-01", endDate: "2027-02-07" });
    expect(leave.status).toBe(201);

    const period = await createPeriod(app, org, "2027-02-01", "2027-02-07");

    const generated = await request(app)
      .post(`/api/organizations/${org.organizationId}/schedule-periods/${period.id}/generate`)
      .set(bearer(org.token))
      .send({});
    expect(generated.status).toBe(422);
    const details = generated.body.details as Array<{
      date: string;
      roleName: string;
      missing: number;
    }>;
    expect(details).toHaveLength(7);
    expect(details[0]).toMatchObject({
      date: "2027-02-01",
      roleName: "Manager",
      missing: 1,
    });

    const assignments = await request(app)
      .get(`/api/organizations/${org.organizationId}/schedule-periods/${period.id}/assignments`)
      .set(bearer(org.token));
    expect(assignments.body.data).toHaveLength(0);
    expect(assignments.body.total).toBe(0);
  });

  it("validates dates, generation options and cross-tenant access", async () => {
    const orgA = await registerOrg(app);
    const orgB = await registerOrg(app);

    const backwards = await request(app)
      .post(`/api/organizations/${orgA.organizationId}/schedule-periods`)
      .set(bearer(orgA.token))
      .send({
        name: "Backwards",
        startDate: "2027-01-14",
        endDate: "2027-01-01",
      });
    expect(backwards.status).toBe(400);

    const impossibleDate = await request(app)
      .post(`/api/organizations/${orgA.organizationId}/schedule-periods`)
      .set(bearer(orgA.token))
      .send({
        name: "Impossible",
        startDate: "2027-02-30",
        endDate: "2027-03-07",
      });
    expect(impossibleDate.status).toBe(400);

    const tooLong = await request(app)
      .post(`/api/organizations/${orgA.organizationId}/schedule-periods`)
      .set(bearer(orgA.token))
      .send({
        name: "Too long",
        startDate: "2027-01-01",
        endDate: "2028-06-01",
      });
    expect(tooLong.status).toBe(400);

    // Cross-tenant: B cannot create or read A's periods.
    const foreignCreate = await request(app)
      .post(`/api/organizations/${orgA.organizationId}/schedule-periods`)
      .set(bearer(orgB.token))
      .send({
        name: "Foreign",
        startDate: "2027-01-01",
        endDate: "2027-01-07",
      });
    expect(foreignCreate.status).toBe(403);

    const missing = await request(app)
      .get(
        `/api/organizations/${orgA.organizationId}/schedule-periods/00000000-0000-0000-0000-000000000000`,
      )
      .set(bearer(orgA.token));
    expect(missing.status).toBe(404);

    // Another org's employee id under A's path → 404 (org-scoped lookup;
    // existence of foreign tenants' records is not leaked).
    const employeeB = await createEmployee(app, orgB, "B Worker", "33330001");
    const foreignAvailability = await request(app)
      .post(`/api/organizations/${orgA.organizationId}/employees/${employeeB.id}/availabilities`)
      .set(bearer(orgA.token))
      .send({ startDate: "2027-01-01", endDate: "2027-01-02" });
    expect(foreignAvailability.status).toBe(404);

    const employeeA = await createEmployee(app, orgA, "A Worker", "33330002");
    const badRange = await request(app)
      .post(`/api/organizations/${orgA.organizationId}/employees/${employeeA.id}/availabilities`)
      .set(bearer(orgA.token))
      .send({ startDate: "2027-01-05", endDate: "2027-01-01" });
    expect(badRange.status).toBe(400);

    const period = await createPeriod(app, orgA, "2027-03-01", "2027-03-07");
    const badOptions = await request(app)
      .post(`/api/organizations/${orgA.organizationId}/schedule-periods/${period.id}/generate`)
      .set(bearer(orgA.token))
      .send({ maxConsecutiveWorkDays: 0 });
    expect(badOptions.status).toBe(400);
  });

  it("refuses to publish a period with no generated assignments", async () => {
    const { org } = await setupStaffedOrg(app);
    const period = await createPeriod(app, org, "2027-03-01", "2027-03-07");

    const published = await request(app)
      .post(periodUrl(org, period.id, "/publish"))
      .set(bearer(org.token))
      .send({});
    expect(published.status).toBe(409);

    const fetched = await request(app).get(periodUrl(org, period.id)).set(bearer(org.token));
    expect(fetched.status).toBe(200);
    expect(fetched.body.status).toBe("DRAFT");
  });

  it("refuses to publish when the period dates were extended after generation", async () => {
    const { org } = await setupStaffedOrg(app);
    const period = await createPeriod(app, org, "2027-03-01", "2027-03-07");
    await generatePeriod(app, org, period.id);

    const extended = await request(app)
      .patch(periodUrl(org, period.id))
      .set(bearer(org.token))
      .send({ endDate: "2027-03-14" });
    expect(extended.status).toBe(200);

    const published = await request(app)
      .post(periodUrl(org, period.id, "/publish"))
      .set(bearer(org.token))
      .send({});
    expect(published.status).toBe(409);
  });

  it("serializes generation behind an in-flight publish instead of overwriting it", async () => {
    const { org } = await setupStaffedOrg(app);
    const period = await createPeriod(app, org, "2027-03-01", "2027-03-07");
    await generatePeriod(app, org, period.id);

    // Simulate an in-flight publish: UPDATE the row to PUBLISHED and hold
    // the row lock uncommitted. A regeneration started now must wait for
    // the publish to commit and then lose with 409 — not write new
    // assignments into the just-published period.
    let releaseLock: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    let signalLocked: () => void = () => undefined;
    const locked = new Promise<void>((resolve) => {
      signalLocked = resolve;
    });
    const holder = prisma.$transaction(async (tx) => {
      await tx.$executeRaw`UPDATE "schedule_periods" SET "status" = 'PUBLISHED' WHERE "id" = ${period.id}::uuid`;
      signalLocked();
      await gate;
    });
    await locked;

    const generatePromise = request(app)
      .post(periodUrl(org, period.id, "/generate"))
      .set(bearer(org.token))
      .send({});
    let settled = false;
    void generatePromise.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(settled).toBe(false);

    releaseLock();
    const generated = await generatePromise;
    expect(generated.status).toBe(409);
    await holder;

    const assignmentsRes = await request(app)
      .get(periodUrl(org, period.id, "/assignments?limit=200"))
      .set(bearer(org.token));
    expect(assignmentsRes.body.total).toBe(28);
  });

  it("rejects overlapping periods for the same organization but allows adjacent ones", async () => {
    const org = await registerOrg(app);
    const periodsUrl = `/api/organizations/${org.organizationId}/schedule-periods`;
    await createPeriod(app, org, "2027-01-01", "2027-01-07");

    const overlapping = await request(app)
      .post(periodsUrl)
      .set(bearer(org.token))
      .send({ name: "Overlap", startDate: "2027-01-07", endDate: "2027-01-14" });
    expect(overlapping.status).toBe(409);

    const enclosing = await request(app)
      .post(periodsUrl)
      .set(bearer(org.token))
      .send({ name: "Enclosing", startDate: "2026-12-31", endDate: "2027-01-01" });
    expect(enclosing.status).toBe(409);

    const adjacentRes = await request(app)
      .post(periodsUrl)
      .set(bearer(org.token))
      .send({ name: "Adjacent", startDate: "2027-01-08", endDate: "2027-01-14" });
    expect(adjacentRes.status).toBe(201);
    const adjacentId = adjacentRes.body.period.id as string;

    const movedIntoOverlap = await request(app)
      .patch(periodUrl(org, adjacentId))
      .set(bearer(org.token))
      .send({ startDate: "2027-01-07" });
    expect(movedIntoOverlap.status).toBe(409);

    const extendedAway = await request(app)
      .patch(periodUrl(org, adjacentId))
      .set(bearer(org.token))
      .send({ endDate: "2027-01-21" });
    expect(extendedAway.status).toBe(200);
  });

  it("protects published history from employee/role deletion and keeps the snapshot role", async () => {
    const { org, managerRole, workerRole, workerOne } = await setupStaffedOrg(app);
    const period = await createPeriod(app, org, "2027-01-01", "2027-01-07");
    await generatePeriod(app, org, period.id);

    const published = await request(app)
      .post(periodUrl(org, period.id, "/publish"))
      .set(bearer(org.token))
      .send({});
    expect(published.status).toBe(200);

    const deleteEmployee = await request(app)
      .delete(`/api/organizations/${org.organizationId}/employees/${workerOne.id}`)
      .set(bearer(org.token));
    expect(deleteEmployee.status).toBe(409);

    const deleteRole = await request(app)
      .delete(`/api/organizations/${org.organizationId}/roles/${workerRole.id}`)
      .set(bearer(org.token));
    expect(deleteRole.status).toBe(409);

    const renameRole = await request(app)
      .put(`/api/organizations/${org.organizationId}/roles/${workerRole.id}`)
      .set(bearer(org.token))
      .send({ name: "Crew" });
    expect(renameRole.status).toBe(409);

    // Reassigning the employee afterwards must not rewrite history: the
    // published assignments still carry the role from generation time.
    const reassigned = await request(app)
      .put(`/api/organizations/${org.organizationId}/employees/${workerOne.id}`)
      .set(bearer(org.token))
      .send({ roleId: managerRole.id });
    expect(reassigned.status).toBe(200);

    const assignmentsRes = await request(app)
      .get(periodUrl(org, period.id, "/assignments?limit=200"))
      .set(bearer(org.token));
    expect(assignmentsRes.status).toBe(200);
    const workerRows = (assignmentsRes.body.data as AssignmentRow[]).filter(
      (row) => row.employeeId === workerOne.id,
    );
    expect(workerRows).toHaveLength(7);
    for (const row of workerRows) {
      expect(row.employeeRole).toBe("Worker");
    }
  });

  it("allows deleting an employee whose assignments are only in DRAFT periods", async () => {
    const { org, workerOne } = await setupStaffedOrg(app);
    const period = await createPeriod(app, org, "2027-01-01", "2027-01-07");
    await generatePeriod(app, org, period.id);

    const deleted = await request(app)
      .delete(`/api/organizations/${org.organizationId}/employees/${workerOne.id}`)
      .set(bearer(org.token));
    expect(deleted.status).toBe(200);

    const assignmentsRes = await request(app)
      .get(periodUrl(org, period.id, "/assignments?limit=200"))
      .set(bearer(org.token));
    expect(assignmentsRes.body.total).toBe(21);
  });
});
