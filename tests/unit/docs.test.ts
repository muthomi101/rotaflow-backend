import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { loadEnv } from "../../src/config/env";
import { openApiSpec } from "../../src/openapi/spec";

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
  "/api/employers/register",
  "/api/employers/login",
  "/api/employers",
  "/api/employers/{id}",
  "/api/employers/{employerId}/employees",
  "/api/employers/{employerId}/employees/{id}",
  "/api/employers/{employerId}/roles",
  "/api/employers/{employerId}/roles/{id}",
  "/api/employers/{employerId}/schedule",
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
    expect(operationCount).toBe(21);
  });

  it("declares no authentication that the API does not enforce", async () => {
    const res = await request(app).get("/openapi.json");
    const serialized = JSON.stringify(res.body);

    expect(serialized).not.toContain("bearerAuth");
    expect(serialized).not.toContain('"security"');
    expect(serialized).not.toContain("swagger");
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
