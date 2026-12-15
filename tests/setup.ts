import "dotenv/config";

// Test environment defaults. Must run before any src/** module is imported
// (config/env.ts validates eagerly and the Prisma client reads DATABASE_URL).
// dotenv above loads .env (when present) so TEST_DATABASE_URL from .env is
// honoured; real environment variables still take precedence, and a missing
// .env file (CI) is a no-op.
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
process.env.DATABASE_URL ??=
  "postgresql://postgres:postgres@localhost:5433/rotaflow_test?schema=public";
process.env.JWT_SECRET ??= "test-secret-for-vitest-only";
