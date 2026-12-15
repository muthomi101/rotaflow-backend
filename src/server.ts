import "dotenv/config";

import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Connect to the database with bounded exponential backoff + jitter.
 * Orchestrators (compose/Render) restart crashed processes, so after the
 * retry budget is exhausted we fail fast instead of hanging forever.
 */
async function connectWithRetry(
  maxAttempts = 10,
  baseDelayMs = 500,
  maxDelayMs = 5_000,
): Promise<void> {
  let delay = baseDelayMs;
  for (let attempt = 1; ; attempt++) {
    try {
      await prisma.$connect();
      console.log(`Database connected (attempt ${attempt}).`);
      return;
    } catch (err) {
      if (attempt >= maxAttempts) throw err;
      const waitMs = Math.round(delay + Math.random() * 250);
      const raw = err instanceof Error ? err.message : String(err);
      const reason =
        raw
          .split("\n")
          .map((line) => line.trim())
          .find(Boolean) ?? "unknown error";
      console.error(
        `Database connection attempt ${attempt} failed (${reason.replace(/:\/\/(.+?)@/, "://***@")}); retrying in ${waitMs}ms...`,
      );
      await sleep(waitMs);
      delay = Math.min(delay * 2, maxDelayMs);
    }
  }
}

async function main(): Promise<void> {
  await connectWithRetry();

  const app = createApp(env);
  const server = app.listen(env.PORT, () => {
    console.log(`Server is running on port ${env.PORT}`);
    console.log(`API reference: http://localhost:${env.PORT}/api-reference`);
  });

  const shutdown = (signal: string): void => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    const forceExit = setTimeout(() => {
      console.error("Graceful shutdown timed out; forcing exit.");
      process.exit(1);
    }, 10_000);
    forceExit.unref();

    server.close(() => {
      clearTimeout(forceExit);
      void prisma
        .$disconnect()
        .then(() => process.exit(0))
        .catch(() => process.exit(1));
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
