import { PrismaClient } from "@prisma/client";

/**
 * Singleton Prisma client. DATABASE_URL is read from the environment
 * (validated in config/env.ts at server startup) by the generated client.
 */
export const prisma = new PrismaClient();
