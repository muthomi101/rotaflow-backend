import { z } from "zod";

const passwordSchema = z.string().min(8, "Password must be at least 8 characters").max(72);

// Emails are identity keys: trim and lowercase before validation so
// "Jane@Example.com", "jane@example.com" and " jane@example.com " are
// one account, not duplicates that cannot log in to each other.
const emailSchema = z.string().trim().toLowerCase().pipe(z.email());

// ---- Params ---------------------------------------------------------------

export const organizationParamsSchema = z.object({
  organizationId: z.uuid(),
});

export const organizationUserParamsSchema = z.object({
  organizationId: z.uuid(),
  userId: z.uuid(),
});

export const employeeParamsSchema = z.object({
  id: z.uuid(),
});

export const roleParamsSchema = z.object({
  id: z.uuid(),
});

// ---- Auth -----------------------------------------------------------------

export const registerSchema = z.strictObject({
  name: z.string().trim().min(1),
  email: emailSchema,
  password: passwordSchema,
  nationalId: z.string().trim().min(1),
  phoneNumber: z.string().trim().min(1),
  organizationName: z.string().trim().min(1),
  departmentName: z.string().trim().min(1),
});

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1),
});

export const changePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});

// ---- Organization & users ---------------------------------------------------

export const updateOrganizationSchema = z.strictObject({
  name: z.string().trim().min(1).optional(),
  departmentName: z.string().trim().min(1).optional(),
  phoneNumber: z.string().trim().min(1).optional(),
  email: emailSchema.optional(),
});

export const createUserSchema = z.strictObject({
  name: z.string().trim().min(1),
  email: emailSchema,
  password: passwordSchema,
  role: z.enum(["ADMIN", "MANAGER"]).default("MANAGER"),
});

export const updateUserSchema = z.strictObject({
  role: z.enum(["ADMIN", "MANAGER"]).optional(),
  isActive: z.boolean().optional(),
});

// ---- Employees --------------------------------------------------------------

export const createEmployeeSchema = z.strictObject({
  name: z.string().trim().min(1),
  nationalId: z.string().trim().min(1),
  phoneNumber: z.string().trim().min(1).optional(),
  email: emailSchema.optional(),
  roleId: z.uuid().optional(),
});

export const updateEmployeeSchema = z.strictObject({
  name: z.string().trim().min(1).optional(),
  nationalId: z.string().trim().min(1).optional(),
  phoneNumber: z.string().trim().min(1).optional(),
  email: emailSchema.optional(),
  roleId: z.uuid().optional(),
});

// ---- Roles --------------------------------------------------------------------

export const createRoleSchema = z.strictObject({
  name: z.string().trim().min(1),
  description: z.string().optional(),
  // Optional (no schema default): updateRoleSchema is createRoleSchema.partial(),
  // and a .default() here would silently reset minPerDay on partial updates.
  // The controller applies the default (1) on create.
  minPerDay: z.number().int().min(0).max(100).optional(),
});

export const updateRoleSchema = createRoleSchema.partial();

// ---- Schedule periods ---------------------------------------------------------

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format")
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, "Invalid calendar date");

const endOnOrAfterStart = (value: { startDate: string; endDate: string }) =>
  value.endDate >= value.startDate;

const MAX_PERIOD_DAYS = 366;

export const periodParamsSchema = z.object({
  periodId: z.uuid(),
});

export const createPeriodSchema = z
  .strictObject({
    name: z.string().trim().min(1),
    startDate: dateString,
    endDate: dateString,
  })
  .refine(endOnOrAfterStart, "endDate must be on or after startDate")
  .refine(
    (value) =>
      Math.round((Date.parse(value.endDate) - Date.parse(value.startDate)) / 86_400_000) <
      MAX_PERIOD_DAYS,
    `Period must not exceed ${MAX_PERIOD_DAYS} days`,
  );

export const updatePeriodSchema = z
  .strictObject({
    name: z.string().trim().min(1).optional(),
    startDate: dateString.optional(),
    endDate: dateString.optional(),
  })
  .refine(
    (value) =>
      value.startDate === undefined ||
      value.endDate === undefined ||
      endOnOrAfterStart(value as { startDate: string; endDate: string }),
    "endDate must be on or after startDate",
  );

export const generatePeriodSchema = z.strictObject({
  minRestDaysPerWeek: z.number().int().min(0).max(6).default(1),
  maxConsecutiveWorkDays: z.number().int().min(1).max(14).default(6),
});

// ---- Availability (leave / unavailable ranges) --------------------------------

export const availabilityItemParamsSchema = z.object({
  id: z.uuid(),
  availabilityId: z.uuid(),
});

export const createAvailabilitySchema = z
  .strictObject({
    startDate: dateString,
    endDate: dateString,
    reason: z.string().trim().max(255).optional(),
  })
  .refine(endOnOrAfterStart, "endDate must be on or after startDate");

export type RegisterBody = z.infer<typeof registerSchema>;
export type LoginBody = z.infer<typeof loginSchema>;
export type ChangePasswordBody = z.infer<typeof changePasswordSchema>;
export type UpdateOrganizationBody = z.infer<typeof updateOrganizationSchema>;
export type CreateUserBody = z.infer<typeof createUserSchema>;
export type UpdateUserBody = z.infer<typeof updateUserSchema>;
export type CreateEmployeeBody = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeBody = z.infer<typeof updateEmployeeSchema>;
export type CreateRoleBody = z.infer<typeof createRoleSchema>;
export type UpdateRoleBody = z.infer<typeof updateRoleSchema>;
export type CreateAvailabilityBody = z.infer<typeof createAvailabilitySchema>;
export type CreatePeriodBody = z.infer<typeof createPeriodSchema>;
export type UpdatePeriodBody = z.infer<typeof updatePeriodSchema>;
export type GeneratePeriodBody = z.infer<typeof generatePeriodSchema>;
