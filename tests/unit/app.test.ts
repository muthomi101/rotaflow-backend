import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../../src/app.js";
import { loadEnv } from "../../src/config/env.js";

const app = createApp(
  loadEnv({
    DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/rotaflow?schema=public",
    JWT_SECRET: "unit-test-secret",
    CORS_ORIGINS: "http://localhost:5173",
  }),
);

describe("app skeleton", () => {
  it("GET /health/live returns ok without touching the database", async () => {
    const res = await request(app).get("/health/live");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(typeof res.body.timestamp).toBe("string");
  });

  it("GET /health/ready reports db state (200) or not_ready (503)", async () => {
    const res = await request(app).get("/health/ready");
    expect([200, 503]).toContain(res.status);
    expect(res.body.db).toMatch(/^(up|down)$/);
    expect(res.headers["x-request-id"]).toEqual(expect.any(String));
  });

  it("GET / returns the running message", async () => {
    const res = await request(app).get("/");
    expect(res.status).toBe(200);
    expect(res.text).toContain("Rotaflow backend is running.");
  });

  it("unknown routes return the JSON 404 handler", async () => {
    const res = await request(app).get("/no-such-route");
    expect(res.status).toBe(404);
    expect(res.body.message).toContain("Route not found");
  });

  it("malformed JSON returns 400 via the central error handler", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send("{not json");
    expect(res.status).toBe(400);
    expect(res.body.message).toContain("Malformed JSON");
    expect(res.body.requestId).toEqual(expect.any(String));
  });

  it("disallowed CORS origin returns 403", async () => {
    const res = await request(app).get("/health/live").set("Origin", "http://evil.example");
    expect(res.status).toBe(403);
  });

  it("sets security headers and hides X-Powered-By", async () => {
    const res = await request(app).get("/health/live");
    expect(res.status).toBe(200);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("DENY");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("applies TRUST_PROXY_HOPS from config", () => {
    const proxyApp = createApp(
      loadEnv({
        DATABASE_URL: "postgresql://example/db",
        JWT_SECRET: "unit-test-secret",
        TRUST_PROXY_HOPS: "1",
      }),
    );
    expect(proxyApp.get("trust proxy")).toBe(1);
  });

  it("allows same-origin requests (e.g. Scalar try-it) regardless of CORS_ORIGINS", async () => {
    const res = await request(app)
      .get("/health/live")
      .set("Host", "api.example.test:5000")
      .set("Origin", "http://api.example.test:5000");
    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe("http://api.example.test:5000");
  });

  it("allows same-origin CORS preflight with Authorization (Scalar try-it)", async () => {
    const res = await request(app)
      .options("/api/auth/login")
      .set("Host", "api.example.test:5000")
      .set("Origin", "http://api.example.test:5000")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "authorization,content-type");
    expect(res.status).toBe(204);
  });

  it("rejects origins whose port differs from the Host header", async () => {
    const res = await request(app)
      .get("/health/live")
      .set("Host", "api.example.test:5000")
      .set("Origin", "http://api.example.test:9999");
    expect(res.status).toBe(403);
  });
});

describe("loadEnv", () => {
  it("fails fast when JWT_SECRET is missing", () => {
    expect(() => loadEnv({ DATABASE_URL: "postgresql://example/db" })).toThrow(/JWT_SECRET/);
  });

  it("parses and defaults PORT / NODE_ENV, splits CORS_ORIGINS", () => {
    const config = loadEnv({
      DATABASE_URL: "postgresql://example/db",
      JWT_SECRET: "unit-test-secret",
      CORS_ORIGINS: "http://a.test, http://b.test",
    });
    expect(config.PORT).toBe(5000);
    expect(config.NODE_ENV).toBe("development");
    expect(config.corsOrigins).toEqual(["http://a.test", "http://b.test"]);
    expect(config.trustProxyHops).toBe(0);
  });

  it("rejects out-of-range PORT and TRUST_PROXY_HOPS", () => {
    expect(() =>
      loadEnv({
        DATABASE_URL: "postgresql://example/db",
        JWT_SECRET: "unit-test-secret",
        PORT: "70000",
      }),
    ).toThrow(/PORT/);
    expect(() =>
      loadEnv({
        DATABASE_URL: "postgresql://example/db",
        JWT_SECRET: "unit-test-secret",
        TRUST_PROXY_HOPS: "9",
      }),
    ).toThrow(/TRUST_PROXY_HOPS/);
  });

  it("requires a long, non-placeholder JWT_SECRET in production", () => {
    const base = { DATABASE_URL: "postgresql://example/db", NODE_ENV: "production" };
    expect(() => loadEnv({ ...base, JWT_SECRET: "short-but-valid-in-dev" })).toThrow(/JWT_SECRET/);
    expect(() => loadEnv({ ...base, JWT_SECRET: "replace-with-a-long-random-string" })).toThrow(
      /JWT_SECRET/,
    );
    expect(() => loadEnv({ ...base, JWT_SECRET: "supersecretkey" })).toThrow(/JWT_SECRET/);
    const config = loadEnv({ ...base, JWT_SECRET: "r".repeat(64) });
    expect(config.NODE_ENV).toBe("production");
  });

  it("defaults CORS_ORIGINS to an empty allowlist (no origins hardcoded in code)", () => {
    const config = loadEnv({
      DATABASE_URL: "postgresql://example/db",
      JWT_SECRET: "unit-test-secret",
    });
    expect(config.corsOrigins).toEqual([]);
  });
});
