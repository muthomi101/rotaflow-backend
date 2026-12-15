import "dotenv/config";

import { createApp } from "./app";
import { env } from "./config/env";
import { prisma } from "./config/prisma";

async function main(): Promise<void> {
  await prisma.$connect();
  console.log("Database connected.");

  const app = createApp(env);
  const server = app.listen(env.PORT, () => {
    console.log(`Server is running on port ${env.PORT}`);
    console.log(`Swagger docs: http://localhost:${env.PORT}/api-docs`);
  });

  const shutdown = (signal: string): void => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(() => {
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
