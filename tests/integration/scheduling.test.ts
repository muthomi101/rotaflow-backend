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
});
