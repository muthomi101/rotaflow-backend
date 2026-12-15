import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../generated/prisma/client.js";
import { env } from "./env.js";

/**
 * Singleton Prisma client. Prisma 7 ships no query engine: the client
 * talks to PostgreSQL through the pg driver adapter. DATABASE_URL comes
 * from the validated env (config/env.ts), so import order cannot yield
 * an unvalidated connection string. connectionTimeoutMillis matches the
 * Prisma 6 engine default (pg itself defaults to no timeout).
 */
const adapter = new PrismaPg({
  connectionString: env.DATABASE_URL,
  connectionTimeoutMillis: 5_000,
});

export const prisma = new PrismaClient({ adapter });
