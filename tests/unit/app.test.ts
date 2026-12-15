import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { loadEnv } from "../../src/config/env";

const app = createApp(
  loadEnv({
    DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/rotaflow?schema=public",
    JWT_SECRET: "unit-test-secret",
    CORS_ORIGINS: "http://localhost:5173",
  }),
);

describe("app skeleton", () => {
  it("GET /health returns ok", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(typeof res.body.timestamp).toBe("string");
  });

  it("GET / returns the running message", async () => {
    const res = await request(app).get("/");
    expect(res.status).toBe(200);
    expect(res.text).toContain("Rotaflow backend is running.");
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
  });
});
