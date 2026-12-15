import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../../src/app.js";
import { loadEnv } from "../../src/config/env.js";
import { openApiSpec } from "../../src/openapi/spec.js";

const app = createApp(
  loadEnv({
    DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/rotaflow?schema=public",
    JWT_SECRET: "unit-test-secret",
    CORS_ORIGINS: "http://localhost:5173",
  }),
);

// Every path mounted in src/app.ts + src/routes/index.ts, with the
// Express `:param` segments written in OpenAPI `{param}` form.
const EXPECTED_PATHS = [
  "/",
  "/health",
  "/health/live",
  "/health/ready",
  "/api/auth/register",
  "/api/auth/login",
  "/api/auth/me",
  "/api/auth/change-password",
  "/api/organizations/{organizationId}",
  "/api/organizations/{organizationId}/users",
  "/api/organizations/{organizationId}/users/{userId}",
  "/api/organizations/{organizationId}/employees",
  "/api/organizations/{organizationId}/employees/{id}",
  "/api/organizations/{organizationId}/employees/{id}/availabilities",
  "/api/organizations/{organizationId}/employees/{id}/availabilities/{availabilityId}",
  "/api/organizations/{organizationId}/roles",
  "/api/organizations/{organizationId}/roles/{id}",
  "/api/organizations/{organizationId}/schedule-periods",
  "/api/organizations/{organizationId}/schedule-periods/{periodId}",
  "/api/organizations/{organizationId}/schedule-periods/{periodId}/generate",
  "/api/organizations/{organizationId}/schedule-periods/{periodId}/publish",
  "/api/organizations/{organizationId}/schedule-periods/{periodId}/assignments",
];

// Public operations: health/root carry no security entry, register/login
// opt out explicitly. Everything else requires the bearerAuth scheme.
const PUBLIC_OPERATIONS: Array<[string, string]> = [
  ["/api/auth/register", "post"],
  ["/api/auth/login", "post"],
];
const PROTECTED_OPERATIONS: Array<[string, string]> = [
  ["/api/auth/me", "get"],
  ["/api/auth/change-password", "post"],
  ["/api/organizations/{organizationId}", "get"],
  ["/api/organizations/{organizationId}", "patch"],
  ["/api/organizations/{organizationId}", "delete"],
  ["/api/organizations/{organizationId}/users", "post"],
  ["/api/organizations/{organizationId}/users", "get"],
  ["/api/organizations/{organizationId}/users/{userId}", "patch"],
  ["/api/organizations/{organizationId}/employees", "post"],
  ["/api/organizations/{organizationId}/employees/{id}", "delete"],
  ["/api/organizations/{organizationId}/roles/{id}", "put"],
  ["/api/organizations/{organizationId}/schedule-periods", "post"],
  ["/api/organizations/{organizationId}/schedule-periods/{periodId}/generate", "post"],
  ["/api/organizations/{organizationId}/schedule-periods/{periodId}/publish", "post"],
];

describe("API documentation (Scalar + OpenAPI)", () => {
  it("serves the OpenAPI document at /openapi.json", async () => {
    const res = await request(app).get("/openapi.json");

    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe("3.1.0");
    expect(res.body.info.title).toBe("Rotaflow API");
    expect(res.body).toEqual(openApiSpec);
  });

  it("documents exactly the mounted routes (drift guard)", async () => {
    const res = await request(app).get("/openapi.json");

    expect(Object.keys(res.body.paths).sort()).toEqual([...EXPECTED_PATHS].sort());

    const operationCount = Object.values<Record<string, unknown>>(res.body.paths).reduce(
      (total, pathItem) => total + Object.keys(pathItem).length,
      0,
    );
    expect(operationCount).toBe(35);
  });

  it("declares the JWT auth the API actually enforces", async () => {
    const res = await request(app).get("/openapi.json");

    expect(res.body.components.securitySchemes.bearerAuth).toMatchObject({
      type: "http",
      scheme: "bearer",
    });

    for (const [path, method] of PUBLIC_OPERATIONS) {
      expect(res.body.paths[path][method].security).toEqual([]);
    }
    for (const [path, method] of PROTECTED_OPERATIONS) {
      expect(res.body.paths[path][method].security).toEqual([{ bearerAuth: [] }]);
    }
    expect(JSON.stringify(res.body)).not.toContain("swagger");
  });

  it("only references component schemas that exist", async () => {
    const res = await request(app).get("/openapi.json");
    const schemaNames = new Set(Object.keys(res.body.components.schemas));
    const refs = [...JSON.stringify(res.body).matchAll(/#\/components\/schemas\/(\w+)/g)].map(
      (match) => match[1],
    );

    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) {
      expect(schemaNames.has(ref)).toBe(true);
    }
  });

  it("renders the Scalar reference at /api-reference", async () => {
    const res = await request(app).get("/api-reference");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/html");
    expect(res.text).toContain("/openapi.json");
    expect(res.text.toLowerCase()).toContain("scalar");
  });

  it("redirects the legacy /api-docs URL to /api-reference", async () => {
    const res = await request(app).get("/api-docs");

    expect(res.status).toBe(301);
    expect(res.headers.location).toBe("/api-reference");
  });
});
