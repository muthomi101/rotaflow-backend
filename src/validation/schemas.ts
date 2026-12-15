import { z } from "zod";

const passwordSchema = z.string().min(8, "Password must be at least 8 characters").max(72);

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
  email: z.email(),
  password: passwordSchema,
  nationalId: z.string().trim().min(1),
  phoneNumber: z.string().trim().min(1),
  organizationName: z.string().trim().min(1),
  departmentName: z.string().trim().min(1),
});

export const loginSchema = z.strictObject({
  email: z.email(),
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
  email: z.email().optional(),
});

export const createUserSchema = z.strictObject({
  name: z.string().trim().min(1),
  email: z.email(),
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
  email: z.email().optional(),
  roleId: z.uuid().optional(),
});

export const updateEmployeeSchema = z.strictObject({
  name: z.string().trim().min(1).optional(),
  nationalId: z.string().trim().min(1).optional(),
  phoneNumber: z.string().trim().min(1).optional(),
  email: z.email().optional(),
  roleId: z.uuid().optional(),
});

// ---- Roles --------------------------------------------------------------------

export const createRoleSchema = z.strictObject({
  name: z.string().trim().min(1),
  description: z.string().optional(),
});

export const updateRoleSchema = createRoleSchema.partial();

// ---- Schedule -------------------------------------------------------------------

export const generateScheduleSchema = z.strictObject({
  restPerWeek: z.number().int().min(0).max(4).default(1),
});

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
export type GenerateScheduleBody = z.infer<typeof generateScheduleSchema>;
