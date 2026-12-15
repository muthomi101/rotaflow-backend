import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Deliberately not env("DATABASE_URL"): `prisma generate` runs as an
    // install postinstall (CI, Docker build) where no database URL exists
    // yet, and env() would throw while loading this config. Migrate
    // commands fail immediately on an empty URL, and the app validates
    // DATABASE_URL separately at startup (src/config/env.ts).
    url: process.env.DATABASE_URL ?? "",
  },
});
