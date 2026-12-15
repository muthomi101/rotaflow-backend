import express from "express";

import * as organizationController from "../controllers/organizationController.js";
import * as userController from "../controllers/userController.js";
import { organizationScope, requireAuth, requireRole } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  createUserSchema,
  organizationParamsSchema,
  organizationUserParamsSchema,
  updateOrganizationSchema,
  updateUserSchema,
} from "../validation/schemas.js";
import employeeRoutes from "./employeeRoutes.js";
import roleRoutes from "./roleRoutes.js";
import schedulePeriodRoutes from "./schedulePeriodRoutes.js";

const router = express.Router();

// Every organization route requires a valid token; the caller's
// organization (from the token) must match the :organizationId path param.
router.use(requireAuth);

const orgParams = validate({ params: organizationParamsSchema });

/**
 * @swagger
 * tags:
 *   name: Organizations
 *   description: Organizations, their login users, employees, roles and schedules. List endpoints accept ?page=&limit= (default page 1, limit 25, max limit 200) and return {data,total,page,limit}.
 */

/**
 * @swagger
 * /api/organizations/{organizationId}:
 *   get:
 *     summary: Get your organization
 *     tags: [Organizations]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }]
 *     responses:
 *       200: { description: Organization }
 *       403: { description: Organization belongs to another tenant }
 *   patch:
 *     summary: Update your organization (ADMIN only)
 *     tags: [Organizations]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string }
 *               departmentName: { type: string }
 *               phoneNumber: { type: string }
 *               email: { type: string, format: email }
 *     responses:
 *       200: { description: Organization updated }
 *       403: { description: ADMIN role required / foreign organization }
 *   delete:
 *     summary: Delete your organization and all its data (ADMIN only)
 *     tags: [Organizations]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }]
 *     responses:
 *       200: { description: Organization deleted }
 */
router.get(
  "/:organizationId",
  orgParams,
  organizationScope,
  organizationController.getOrganization,
);
router.patch(
  "/:organizationId",
  validate({ params: organizationParamsSchema, body: updateOrganizationSchema }),
  organizationScope,
  requireRole("ADMIN"),
  organizationController.updateOrganization,
);
router.delete(
  "/:organizationId",
  orgParams,
  organizationScope,
  requireRole("ADMIN"),
  organizationController.deleteOrganization,
);

/**
 * @swagger
 * /api/organizations/{organizationId}/users:
 *   post:
 *     summary: Create a login user in your organization (ADMIN only)
 *     tags: [Organizations]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, email, password]
 *             properties:
 *               name: { type: string }
 *               email: { type: string, format: email }
 *               password: { type: string, minLength: 8 }
 *               role: { type: string, enum: [ADMIN, MANAGER], default: MANAGER }
 *     responses:
 *       201: { description: User created }
 *       403: { description: ADMIN role required }
 *   get:
 *     summary: List users in your organization (ADMIN only)
 *     tags: [Organizations]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }]
 *     responses:
 *       200: { description: Paginated users (password hashes never included) }
 */
router.post(
  "/:organizationId/users",
  validate({ params: organizationParamsSchema, body: createUserSchema }),
  organizationScope,
  requireRole("ADMIN"),
  userController.createUser,
);
router.get(
  "/:organizationId/users",
  orgParams,
  organizationScope,
  requireRole("ADMIN"),
  userController.listUsers,
);

/**
 * @swagger
 * /api/organizations/{organizationId}/users/{userId}:
 *   patch:
 *     summary: Update a user's role or active status (ADMIN only; you cannot deactivate yourself)
 *     tags: [Organizations]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: userId, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               role: { type: string, enum: [ADMIN, MANAGER] }
 *               isActive: { type: boolean }
 *     responses:
 *       200: { description: User updated }
 *       403: { description: ADMIN role required }
 *       404: { description: User not found }
 */
router.patch(
  "/:organizationId/users/:userId",
  validate({ params: organizationUserParamsSchema, body: updateUserSchema }),
  organizationScope,
  requireRole("ADMIN"),
  userController.updateUser,
);

router.use("/:organizationId/employees", orgParams, organizationScope, employeeRoutes);
router.use("/:organizationId/roles", orgParams, organizationScope, roleRoutes);
router.use("/:organizationId/schedule-periods", orgParams, organizationScope, schedulePeriodRoutes);

export default router;
