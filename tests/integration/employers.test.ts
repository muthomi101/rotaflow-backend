import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { prisma } from "../../src/config/prisma";

/**
 * Integration suite: exercises the HTTP API against a real PostgreSQL
 * database (apply migrations first: `npm run db:deploy` with
 * TEST_DATABASE_URL pointing at the test DB). Skipped when
 * TEST_DATABASE_URL is not set.
 */
const hasTestDb = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!hasTestDb)("employers, employees, roles & schedule", () => {
  const app = createApp();

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "schedules", "employees", "roles", "employers" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("GET /health/ready reports the database as up", async () => {
    const res = await request(app).get("/health/ready");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "ready", db: "up" });
  });

  it("registers, logs in, and rejects duplicate national IDs", async () => {
    const payload = {
      name: "Jane Employer",
      nationalId: "12345678",
      phoneNumber: "+254700000000",
      organizationName: "Acme Ltd",
      departmentName: "Operations",
      password: "strong-password",
    };

    const created = await request(app).post("/api/employers/register").send(payload);
    expect(created.status).toBe(201);
    expect(created.body.token).toEqual(expect.any(String));
    expect(created.body.id).toEqual(expect.any(String));
    expect(created.body.password).toBeUndefined();

    const duplicate = await request(app).post("/api/employers/register").send(payload);
    expect(duplicate.status).toBe(409);

    const wrongPassword = await request(app)
      .post("/api/employers/login")
      .send({ nationalId: payload.nationalId, password: "wrong-password" });
    expect(wrongPassword.status).toBe(401);

    const login = await request(app)
      .post("/api/employers/login")
      .send({ nationalId: payload.nationalId, password: payload.password });
    expect(login.status).toBe(200);
    expect(login.body.employerId).toBe(created.body.id);
    expect(login.body.token).toEqual(expect.any(String));
  });

  it("manages roles/employees and generates a 4-week schedule", async () => {
    const employer = await prisma.employer.create({
      data: {
        name: "Jane Employer",
        nationalId: "87654321",
        phoneNumber: "+254700000001",
        organizationName: "Acme Ltd",
        departmentName: "Operations",
        password: "hashed-elsewhere",
      },
    });

    const role = await request(app)
      .post(`/api/employers/${employer.id}/roles`)
      .send({ name: "Manager", description: "Manages a team" });
    expect(role.status).toBe(201);

    const duplicateRole = await request(app)
      .post(`/api/employers/${employer.id}/roles`)
      .send({ name: "Manager" });
    expect(duplicateRole.status).toBe(400);

    // Same role name under a different employer is allowed (composite unique).
    const otherEmployer = await prisma.employer.create({
      data: {
        name: "John Employer",
        nationalId: "11112222",
        phoneNumber: "+254700000002",
        organizationName: "Beta Ltd",
        departmentName: "Operations",
        password: "hashed-elsewhere",
      },
    });
    const otherRole = await request(app)
      .post(`/api/employers/${otherEmployer.id}/roles`)
      .send({ name: "Manager" });
    expect(otherRole.status).toBe(201);

    const employee = await request(app).post(`/api/employers/${employer.id}/employees`).send({
      name: "Peter Worker",
      nationalId: "22223333",
      phoneNumber: "+254700000003",
      roleId: role.body.role.id,
    });
    expect(employee.status).toBe(201);
    expect(employee.body.employee.role.name).toBe("Manager");

    const second = await request(app)
      .post(`/api/employers/${employer.id}/employees`)
      .send({ name: "Mary Worker", nationalId: "33334444" });
    expect(second.status).toBe(201);

    const schedule = await request(app)
      .post(`/api/employers/${employer.id}/schedule`)
      .send({ restPerWeek: 1 });
    expect(schedule.status).toBe(201);
    expect(schedule.body.schedule).toHaveLength(8);

    const restByEmployee = new Map<string, number>();
    for (const entry of schedule.body.schedule as Array<{
      employeeId: string;
      status: string;
    }>) {
      if (entry.status === "rest") {
        restByEmployee.set(entry.employeeId, (restByEmployee.get(entry.employeeId) ?? 0) + 1);
      }
    }
    expect(restByEmployee.get(employee.body.employee.id)).toBe(1);
    expect(restByEmployee.get(second.body.employee.id)).toBe(1);

    // Regeneration replaces rather than duplicates rows (unique constraint).
    const regenerated = await request(app)
      .post(`/api/employers/${employer.id}/schedule`)
      .send({ restPerWeek: 1 });
    expect(regenerated.status).toBe(201);
    expect(await prisma.schedule.count({ where: { employerId: employer.id } })).toBe(8);
  });
});
