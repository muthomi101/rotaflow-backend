-- Scheduling core: dated schedule periods replace the week-cycle model.
--   * schedule_periods: named, dated (start/end), DRAFT/PUBLISHED;
--   * schedules: one WORK/REST row per employee per day within a period
--     (the old `week` numbers 1-4 have no dates and cannot be mapped, so
--     legacy schedule rows are deleted below — periods and dated rows are
--     generated fresh; organizations/users/employees/roles are untouched);
--   * employee_availabilities: leave/unavailable date ranges;
--   * roles.minPerDay: minimum staff of the role to schedule each day.
-- The DDL itself is the Prisma-generated diff from the previous schema.

-- CreateEnum
CREATE TYPE "PeriodStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- DropIndex
DROP INDEX "schedules_organizationId_employeeId_week_key";

-- Discard legacy undated (week-based) schedule rows
DELETE FROM "schedules";

-- AlterTable
ALTER TABLE "roles" ADD COLUMN "minPerDay" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "schedules" DROP COLUMN "week",
ADD COLUMN "date" DATE NOT NULL,
ADD COLUMN "periodId" UUID NOT NULL;

-- CreateTable
CREATE TABLE "schedule_periods" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "status" "PeriodStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "schedule_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_availabilities" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employee_availabilities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "employee_availabilities_organizationId_employeeId_startDate_idx" ON "employee_availabilities"("organizationId", "employeeId", "startDate");

-- CreateIndex
CREATE UNIQUE INDEX "schedules_periodId_employeeId_date_key" ON "schedules"("periodId", "employeeId", "date");

-- AddForeignKey
ALTER TABLE "schedule_periods" ADD CONSTRAINT "schedule_periods_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_availabilities" ADD CONSTRAINT "employee_availabilities_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_availabilities" ADD CONSTRAINT "employee_availabilities_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "schedule_periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;
