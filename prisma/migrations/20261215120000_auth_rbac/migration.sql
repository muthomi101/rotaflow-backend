-- Auth/RBAC: employers -> organizations + users, employerId -> organizationId.
-- Hand-written to preserve existing data (the Prisma-generated diff drops
-- the employers table and employerId columns outright):
--   * organizations are copied with their original ids, so renaming
--     employerId -> organizationId keeps every existing reference valid;
--   * one ADMIN user is created per employer, carrying over the password
--     hash. Employers without an email get a placeholder login
--     (migrated-<nationalId>@rotaflow.local) that must be reset by an admin.

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'MANAGER');

-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "nationalId" TEXT NOT NULL,
    "phoneNumber" TEXT NOT NULL,
    "email" TEXT,
    "departmentName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'MANAGER',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "tokenVersion" INTEGER NOT NULL DEFAULT 0,
    "organizationId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- Copy employers to organizations, preserving ids and timestamps
INSERT INTO "organizations" ("id", "name", "nationalId", "phoneNumber", "email", "departmentName", "createdAt", "updatedAt")
SELECT "id", "organizationName", "nationalId", "phoneNumber", "email", "departmentName", "createdAt", "updatedAt"
FROM "employers";

-- Create one ADMIN user per employer, carrying over the password hash
INSERT INTO "users" ("id", "name", "email", "passwordHash", "role", "isActive", "tokenVersion", "organizationId", "createdAt", "updatedAt")
SELECT
    gen_random_uuid(),
    "name",
    COALESCE("email", 'migrated-' || "nationalId" || '@rotaflow.local'),
    "password",
    'ADMIN',
    true,
    0,
    "id",
    "createdAt",
    "updatedAt"
FROM "employers";

-- Rename employerId -> organizationId (values already match organization ids)
ALTER TABLE "employees" RENAME COLUMN "employerId" TO "organizationId";
ALTER TABLE "roles" RENAME COLUMN "employerId" TO "organizationId";
ALTER TABLE "schedules" RENAME COLUMN "employerId" TO "organizationId";

-- DropForeignKey (old employer FKs)
ALTER TABLE "employees" DROP CONSTRAINT "employees_employerId_fkey";
ALTER TABLE "roles" DROP CONSTRAINT "roles_employerId_fkey";
ALTER TABLE "schedules" DROP CONSTRAINT "schedules_employerId_fkey";

-- DropIndex (old per-employer uniques)
DROP INDEX "employees_employerId_nationalId_key";
DROP INDEX "roles_employerId_name_key";
DROP INDEX "schedules_employerId_employeeId_week_key";

-- DropTable
DROP TABLE "employers";

-- CreateIndex
CREATE UNIQUE INDEX "organizations_nationalId_key" ON "organizations"("nationalId");
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE UNIQUE INDEX "employees_organizationId_nationalId_key" ON "employees"("organizationId", "nationalId");
CREATE UNIQUE INDEX "roles_organizationId_name_key" ON "roles"("organizationId", "name");
CREATE UNIQUE INDEX "schedules_organizationId_employeeId_week_key" ON "schedules"("organizationId", "employeeId", "week");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "employees" ADD CONSTRAINT "employees_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "roles" ADD CONSTRAINT "roles_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
