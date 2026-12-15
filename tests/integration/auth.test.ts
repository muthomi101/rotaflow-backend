import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app.js";
import { prisma } from "../../src/config/prisma.js";
import { bearer, registerOrg } from "../helpers.js";

/**
 * Integration suite: auth, RBAC and organization scoping against a real
 * PostgreSQL database (apply migrations first). Skipped when
 * TEST_DATABASE_URL is not set.
 */
const hasTestDb = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!hasTestDb)("auth + RBAC", () => {
  const app = createApp();

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "schedules", "employees", "roles", "users", "organizations" RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("registers (org + ADMIN), validates input, and logs in", async () => {
    const payload = {
      name: "Jane Employer",
      email: "jane@example.com",
      password: "strong-password",
      nationalId: "12345678",
      phoneNumber: "+254700000000",
      organizationName: "Acme Ltd",
      departmentName: "Operations",
    };

    const created = await request(app).post("/api/auth/register").send(payload);
    expect(created.status).toBe(201);
    expect(created.body.token).toEqual(expect.any(String));
    expect(created.body.user.role).toBe("ADMIN");
    expect(created.body.user.passwordHash).toBeUndefined();
    expect(created.body.organization.id).toBe(created.body.user.organizationId);

    const duplicateEmail = await request(app)
      .post("/api/auth/register")
      .send({ ...payload, nationalId: "87654321" });
    expect(duplicateEmail.status).toBe(409);

    const weakPassword = await request(app)
      .post("/api/auth/register")
      .send({ ...payload, email: "other@example.com", nationalId: "11112222", password: "short" });
    expect(weakPassword.status).toBe(400);
    expect(weakPassword.body.details).toBeDefined();

    const wrongPassword = await request(app)
      .post("/api/auth/login")
      .send({ email: payload.email, password: "wrong-password" });
    expect(wrongPassword.status).toBe(401);

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: payload.email, password: payload.password });
    expect(login.status).toBe(200);
    expect(login.body.user.email).toBe(payload.email);
    expect(login.body.organization.name).toBe("Acme Ltd");

    const me = await request(app)
      .get("/api/auth/me")
      .set(bearer(login.body.token as string));
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(payload.email);
  });

  it("rejects missing and garbage tokens", async () => {
    expect((await request(app).get("/api/auth/me")).status).toBe(401);
    const garbage = await request(app).get("/api/auth/me").set(bearer("not-a-real-token"));
    expect(garbage.status).toBe(401);
  });

  it("ADMIN creates MANAGERs; MANAGER cannot manage users", async () => {
    const org = await registerOrg(app);

    const created = await request(app)
      .post(`/api/organizations/${org.organizationId}/users`)
      .set(bearer(org.token))
      .send({
        name: "Mary Manager",
        email: "mary@example.com",
        password: "manager-password",
      });
    expect(created.status).toBe(201);
    expect(created.body.user.role).toBe("MANAGER");
    expect(created.body.user.passwordHash).toBeUndefined();
    const managerId = created.body.user.id as string;

    const managerLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "mary@example.com", password: "manager-password" });
    expect(managerLogin.status).toBe(200);
    const managerToken = managerLogin.body.token as string;

    const managerCreatesUser = await request(app)
      .post(`/api/organizations/${org.organizationId}/users`)
      .set(bearer(managerToken))
      .send({
        name: "Eve Intruder",
        email: "eve@example.com",
        password: "manager-password",
      });
    expect(managerCreatesUser.status).toBe(403);

    const managerListsUsers = await request(app)
      .get(`/api/organizations/${org.organizationId}/users`)
      .set(bearer(managerToken));
    expect(managerListsUsers.status).toBe(403);

    const list = await request(app)
      .get(`/api/organizations/${org.organizationId}/users`)
      .set(bearer(org.token));
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(2);
    expect(list.body.total).toBe(2);

    // Deactivation blocks login and revokes the outstanding token.
    const deactivated = await request(app)
      .patch(`/api/organizations/${org.organizationId}/users/${managerId}`)
      .set(bearer(org.token))
      .send({ isActive: false });
    expect(deactivated.status).toBe(200);

    const relogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "mary@example.com", password: "manager-password" });
    expect(relogin.status).toBe(401);

    const staleToken = await request(app).get("/api/auth/me").set(bearer(managerToken));
    expect(staleToken.status).toBe(401);

    // An admin cannot deactivate themselves.
    const selfDeactivate = await request(app)
      .patch(`/api/organizations/${org.organizationId}/users/${org.userId}`)
      .set(bearer(org.token))
      .send({ isActive: false });
    expect(selfDeactivate.status).toBe(400);
  });

  it("enforces organization scoping on resources and org settings", async () => {
    const orgA = await registerOrg(app);
    const orgB = await registerOrg(app);

    // Cross-tenant reads are forbidden.
    const foreign = await request(app)
      .get(`/api/organizations/${orgA.organizationId}/employees`)
      .set(bearer(orgB.token));
    expect(foreign.status).toBe(403);

    const foreignOrg = await request(app)
      .get(`/api/organizations/${orgA.organizationId}`)
      .set(bearer(orgB.token));
    expect(foreignOrg.status).toBe(403);

    // Malformed UUIDs are validation errors, not 403/404.
    const badUuid = await request(app)
      .get("/api/organizations/not-a-uuid/employees")
      .set(bearer(orgA.token));
    expect(badUuid.status).toBe(400);

    // MANAGER created by A can manage A's resources.
    const manager = await request(app)
      .post(`/api/organizations/${orgA.organizationId}/users`)
      .set(bearer(orgA.token))
      .send({
        name: "Mary Manager",
        email: "mary-a@example.com",
        password: "manager-password",
      });
    expect(manager.status).toBe(201);
    const managerLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "mary-a@example.com", password: "manager-password" });
    const managerToken = managerLogin.body.token as string;

    const role = await request(app)
      .post(`/api/organizations/${orgA.organizationId}/roles`)
      .set(bearer(managerToken))
      .send({ name: "Manager", description: "Team lead" });
    expect(role.status).toBe(201);

    // B's role cannot be assigned to A's employee.
    const roleB = await request(app)
      .post(`/api/organizations/${orgB.organizationId}/roles`)
      .set(bearer(orgB.token))
      .send({ name: "Manager" });
    expect(roleB.status).toBe(201);
    const crossRole = await request(app)
      .post(`/api/organizations/${orgA.organizationId}/employees`)
      .set(bearer(managerToken))
      .send({
        name: "Peter Worker",
        nationalId: "22223333",
        roleId: roleB.body.role.id,
      });
    expect(crossRole.status).toBe(400);

    const employee = await request(app)
      .post(`/api/organizations/${orgA.organizationId}/employees`)
      .set(bearer(managerToken))
      .send({
        name: "Peter Worker",
        nationalId: "22223333",
        roleId: role.body.role.id,
      });
    expect(employee.status).toBe(201);
    expect(employee.body.employee.role.name).toBe("Manager");

    const invalidEmail = await request(app)
      .post(`/api/organizations/${orgA.organizationId}/employees`)
      .set(bearer(managerToken))
      .send({ name: "Bad Email", nationalId: "99998888", email: "not-an-email" });
    expect(invalidEmail.status).toBe(400);

    const period = await request(app)
      .post(`/api/organizations/${orgA.organizationId}/schedule-periods`)
      .set(bearer(managerToken))
      .send({
        name: "January 2027",
        startDate: "2027-01-01",
        endDate: "2027-01-07",
      });
    expect(period.status).toBe(201);
    const periodId = period.body.period.id as string;

    // Single employee in this suite: relax rest rules so dated generation
    // succeeds (rest/coverage depth is covered in scheduling.test.ts).
    const generated = await request(app)
      .post(`/api/organizations/${orgA.organizationId}/schedule-periods/${periodId}/generate`)
      .set(bearer(managerToken))
      .send({ minRestDaysPerWeek: 0, maxConsecutiveWorkDays: 14 });
    expect(generated.status).toBe(201);
    expect(generated.body.assignmentsCreated).toBe(7);

    const assignments = await request(app)
      .get(`/api/organizations/${orgA.organizationId}/schedule-periods/${periodId}/assignments`)
      .set(bearer(managerToken));
    expect(assignments.status).toBe(200);
    expect(assignments.body.data).toHaveLength(7);
    expect(assignments.body.total).toBe(7);

    const badGenerate = await request(app)
      .post(`/api/organizations/${orgA.organizationId}/schedule-periods/${periodId}/generate`)
      .set(bearer(managerToken))
      .send({ maxConsecutiveWorkDays: 0 });
    expect(badGenerate.status).toBe(400);

    // Org settings are ADMIN-only.
    const managerPatch = await request(app)
      .patch(`/api/organizations/${orgA.organizationId}`)
      .set(bearer(managerToken))
      .send({ name: "Hijacked Ltd" });
    expect(managerPatch.status).toBe(403);

    const adminPatch = await request(app)
      .patch(`/api/organizations/${orgA.organizationId}`)
      .set(bearer(orgA.token))
      .send({ name: "Acme Renamed Ltd" });
    expect(adminPatch.status).toBe(200);
    expect(adminPatch.body.organization.name).toBe("Acme Renamed Ltd");
  });

  it("change-password revokes old tokens and issues a working new one", async () => {
    const org = await registerOrg(app, { password: "old-password-1" });

    const wrong = await request(app)
      .post("/api/auth/change-password")
      .set(bearer(org.token))
      .send({ currentPassword: "nope-nope-nope", newPassword: "new-password-2" });
    expect(wrong.status).toBe(401);

    const changed = await request(app)
      .post("/api/auth/change-password")
      .set(bearer(org.token))
      .send({ currentPassword: "old-password-1", newPassword: "new-password-2" });
    expect(changed.status).toBe(200);
    const newToken = changed.body.token as string;
    expect(newToken).not.toBe(org.token);

    const oldTokenMe = await request(app).get("/api/auth/me").set(bearer(org.token));
    expect(oldTokenMe.status).toBe(401);

    const newTokenMe = await request(app).get("/api/auth/me").set(bearer(newToken));
    expect(newTokenMe.status).toBe(200);

    const relogin = await request(app)
      .post("/api/auth/login")
      .send({ email: org.email, password: "new-password-2" });
    expect(relogin.status).toBe(200);
  });

  it("normalizes email case on register and login", async () => {
    const org = await registerOrg(app, { email: "Jane.Doe@Example.COM" });

    const me = await request(app).get("/api/auth/me").set(bearer(org.token));
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe("jane.doe@example.com");

    const upperLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "JANE.DOE@EXAMPLE.COM", password: org.password });
    expect(upperLogin.status).toBe(200);

    const spacedLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "  jane.doe@example.com ", password: org.password });
    expect(spacedLogin.status).toBe(200);
  });

  it("prevents demoting or deactivating the last active admin", async () => {
    const org = await registerOrg(app);

    // Sole admin cannot demote themselves.
    const demoteSole = await request(app)
      .patch(`/api/organizations/${org.organizationId}/users/${org.userId}`)
      .set(bearer(org.token))
      .send({ role: "MANAGER" });
    expect(demoteSole.status).toBe(409);

    // With a second admin present, demotion is allowed again.
    const secondAdmin = await request(app)
      .post(`/api/organizations/${org.organizationId}/users`)
      .set(bearer(org.token))
      .send({
        name: "Adam Admin",
        email: "adam@example.com",
        password: "admin-password-2",
        role: "ADMIN",
      });
    expect(secondAdmin.status).toBe(201);

    const demoteNowAllowed = await request(app)
      .patch(`/api/organizations/${org.organizationId}/users/${org.userId}`)
      .set(bearer(org.token))
      .send({ role: "MANAGER" });
    expect(demoteNowAllowed.status).toBe(200);

    // The second admin is now the last active admin: demotion is blocked,
    // and self-deactivation keeps its existing 400.
    const secondLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "adam@example.com", password: "admin-password-2" });
    expect(secondLogin.status).toBe(200);
    const secondToken = secondLogin.body.token as string;
    const secondId = secondAdmin.body.user.id as string;

    const demoteLast = await request(app)
      .patch(`/api/organizations/${org.organizationId}/users/${secondId}`)
      .set(bearer(secondToken))
      .send({ role: "MANAGER" });
    expect(demoteLast.status).toBe(409);

    const deactivateLast = await request(app)
      .patch(`/api/organizations/${org.organizationId}/users/${secondId}`)
      .set(bearer(secondToken))
      .send({ isActive: false });
    expect(deactivateLast.status).toBe(400);
  });
});
