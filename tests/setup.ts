// Test environment defaults. Must run before any src/** module is imported
// (config/env.ts validates eagerly and the Prisma client reads DATABASE_URL).
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
process.env.DATABASE_URL ??=
  "postgresql://postgres:postgres@localhost:5433/rotaflow_test?schema=public";
process.env.JWT_SECRET ??= "test-secret-for-vitest-only";
