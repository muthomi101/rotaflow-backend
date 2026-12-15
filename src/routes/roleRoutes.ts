import express from "express";

import * as roleController from "../controllers/roleController.js";
import { validate } from "../middleware/validate.js";
import { createRoleSchema, roleParamsSchema, updateRoleSchema } from "../validation/schemas.js";

const router = express.Router({ mergeParams: true });

const idParams = validate({ params: roleParamsSchema });

/**
 * @swagger
 * tags:
 *   name: Roles
 *   description: Job roles within your organization (token-scoped). List endpoints accept ?page=&limit= (default page 1, limit 25, max limit 200) and return {data,total,page,limit}.
 */

/**
 * @swagger
 * /api/organizations/{organizationId}/roles:
 *   post:
 *     summary: Create a role
 *     tags: [Roles]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               name: { type: string, example: "Manager" }
 *               description: { type: string, example: "Manages a team of employees" }
 *               minPerDay: { type: integer, minimum: 0, default: 1, example: 1 }
 *     responses:
 *       201: { description: Role created }
 *       400: { description: Role already exists in this organization }
 *   get:
 *     summary: List roles of your organization
 *     tags: [Roles]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }]
 *     responses:
 *       200: { description: Paginated roles }
 */
router.post("/", validate({ body: createRoleSchema }), roleController.createRole);
router.get("/", roleController.getRoles);

/**
 * @swagger
 * /api/organizations/{organizationId}/roles/{id}:
 *   get:
 *     summary: Get one role
 *     tags: [Roles]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Role }
 *       404: { description: Role not found }
 *   put:
 *     summary: Update a role
 *     tags: [Roles]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string }
 *               description: { type: string }
 *     responses:
 *       200: { description: Role updated }
 *       404: { description: Role not found }
 *   delete:
 *     summary: Delete a role
 *     tags: [Roles]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Role deleted }
 *       404: { description: Role not found }
 */
router.get("/:id", idParams, roleController.getRoleById);
router.put("/:id", idParams, validate({ body: updateRoleSchema }), roleController.updateRole);
router.delete("/:id", idParams, roleController.deleteRole);

export default router;
