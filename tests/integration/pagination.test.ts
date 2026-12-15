import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app.js";
import { prisma } from "../../src/config/prisma.js";
import { bearer, registerOrg } from "../helpers.js";

/**
 * Integration suite: offset pagination envelope on list endpoints against
 * real PostgreSQL. Skipped when TEST_DATABASE_URL is not set.
 */
const hasTestDb = Boolean(process.env.TEST_DATABASE_URL);

interface EmployeeRow {
  id: string;
  name: string;
}

describe.skipIf(!hasTestDb)("pagination", () => {
  const app = createApp();

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "schedules", "schedule_periods", "employee_availabilities", "employees", "roles", "users", "organizations" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("returns paginated envelopes with stable ordering and validates params", async () => {
    const org = await registerOrg(app);

    for (const [name, nationalId] of [
      ["E One", "4001"],
      ["E Two", "4002"],
      ["E Three", "4003"],
    ] as const) {
      const created = await request(app)
        .post(`/api/organizations/${org.organizationId}/employees`)
        .set(bearer(org.token))
        .send({ name, nationalId });
      expect(created.status).toBe(201);
    }

    const page1 = await request(app)
      .get(`/api/organizations/${org.organizationId}/employees?page=1&limit=2`)
      .set(bearer(org.token));
    expect(page1.status).toBe(200);
    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.total).toBe(3);
    expect(page1.body.page).toBe(1);
    expect(page1.body.limit).toBe(2);
    const page1Ids = (page1.body.data as EmployeeRow[]).map((row) => row.id);

    const page2 = await request(app)
      .get(`/api/organizations/${org.organizationId}/employees?page=2&limit=2`)
      .set(bearer(org.token));
    expect(page2.status).toBe(200);
    expect(page2.body.data).toHaveLength(1);
    expect(page2.body.total).toBe(3);
    const page2Ids = (page2.body.data as EmployeeRow[]).map((row) => row.id);

    // Pages are disjoint and together cover everyone exactly once.
    expect(new Set([...page1Ids, ...page2Ids]).size).toBe(3);

    // Defaults: page 1, limit 25.
    const defaults = await request(app)
      .get(`/api/organizations/${org.organizationId}/employees`)
      .set(bearer(org.token));
    expect(defaults.body.page).toBe(1);
    expect(defaults.body.limit).toBe(25);
    expect(defaults.body.data).toHaveLength(3);

    for (const query of ["limit=201", "limit=0", "page=0", "page=abc"]) {
      const invalid = await request(app)
        .get(`/api/organizations/${org.organizationId}/employees?${query}`)
        .set(bearer(org.token));
      expect(invalid.status).toBe(400);
    }
  });
});
