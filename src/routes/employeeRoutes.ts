import express from "express";

import * as availabilityController from "../controllers/availabilityController.js";
import * as employeeController from "../controllers/employeeController.js";
import { validate } from "../middleware/validate.js";
import {
  availabilityItemParamsSchema,
  createAvailabilitySchema,
  createEmployeeSchema,
  employeeParamsSchema,
  updateEmployeeSchema,
} from "../validation/schemas.js";

const router = express.Router({ mergeParams: true });

const idParams = validate({ params: employeeParamsSchema });

/**
 * @swagger
 * tags:
 *   name: Employees
 *   description: Employees of your organization (token-scoped). List endpoints accept ?page=&limit= (default page 1, limit 25, max limit 200) and return {data,total,page,limit}.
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
 *       200: { description: Paginated employees ({data,total,page,limit}) with their roles }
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

/**
 * @swagger
 * /api/organizations/{organizationId}/employees/{id}/availabilities:
 *   post:
 *     summary: Mark an employee unavailable (leave) for a date range — the generator never assigns work then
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
 *             required: [startDate, endDate]
 *             properties:
 *               startDate: { type: string, format: date, example: "2027-01-10" }
 *               endDate: { type: string, format: date, example: "2027-01-14" }
 *               reason: { type: string, example: "Annual leave" }
 *     responses:
 *       201: { description: Availability created }
 *       404: { description: Employee not found }
 *   get:
 *     summary: List an employee's availability ranges
 *     tags: [Employees]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Paginated availability ranges ordered by startDate }
 */
router.post(
  "/:id/availabilities",
  idParams,
  validate({ body: createAvailabilitySchema }),
  availabilityController.createAvailability,
);
router.get("/:id/availabilities", idParams, availabilityController.listAvailabilities);

/**
 * @swagger
 * /api/organizations/{organizationId}/employees/{id}/availabilities/{availabilityId}:
 *   delete:
 *     summary: Delete an availability range
 *     tags: [Employees]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: availabilityId, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Availability deleted }
 *       404: { description: Availability not found }
 */
router.delete(
  "/:id/availabilities/:availabilityId",
  validate({ params: availabilityItemParamsSchema }),
  availabilityController.deleteAvailability,
);

export default router;
