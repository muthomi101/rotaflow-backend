import express from "express";

import * as employeeController from "../controllers/employeeController";
import { validate } from "../middleware/validate";
import {
  createEmployeeSchema,
  employeeParamsSchema,
  updateEmployeeSchema,
} from "../validation/schemas";

const router = express.Router({ mergeParams: true });

const idParams = validate({ params: employeeParamsSchema });

/**
 * @swagger
 * tags:
 *   name: Employees
 *   description: Employees of your organization (token-scoped)
 */

/**
 * @swagger
 * /api/organizations/{organizationId}/employees:
 *   post:
 *     summary: Create an employee
 *     tags: [Employees]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, nationalId]
 *             properties:
 *               name: { type: string }
 *               nationalId: { type: string }
 *               phoneNumber: { type: string }
 *               email: { type: string, format: email }
 *               roleId: { type: string, format: uuid }
 *     responses:
 *       201: { description: Employee created }
 *       400: { description: Validation failed / role not in this organization }
 *   get:
 *     summary: List employees of your organization
 *     tags: [Employees]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }]
 *     responses:
 *       200: { description: Employees with their roles }
 */
router.post("/", validate({ body: createEmployeeSchema }), employeeController.createEmployee);
router.get("/", employeeController.getEmployees);

/**
 * @swagger
 * /api/organizations/{organizationId}/employees/{id}:
 *   get:
 *     summary: Get one employee
 *     tags: [Employees]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Employee }
 *       404: { description: Employee not found }
 *   put:
 *     summary: Update an employee
 *     tags: [Employees]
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
 *               nationalId: { type: string }
 *               phoneNumber: { type: string }
 *               email: { type: string, format: email }
 *               roleId: { type: string, format: uuid }
 *     responses:
 *       200: { description: Employee updated }
 *       404: { description: Employee not found }
 *   delete:
 *     summary: Delete an employee (and their schedule entries)
 *     tags: [Employees]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Employee deleted }
 *       404: { description: Employee not found }
 */
router.get("/:id", idParams, employeeController.getEmployeeById);
router.put(
  "/:id",
  idParams,
  validate({ body: updateEmployeeSchema }),
  employeeController.updateEmployee,
);
router.delete("/:id", idParams, employeeController.deleteEmployee);

export default router;
