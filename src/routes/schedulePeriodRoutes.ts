import express from "express";
import { rateLimit } from "express-rate-limit";

import * as periodController from "../controllers/schedulePeriodController.js";
import { validate } from "../middleware/validate.js";
import {
  createPeriodSchema,
  generatePeriodSchema,
  periodParamsSchema,
  updatePeriodSchema,
} from "../validation/schemas.js";

const router = express.Router({ mergeParams: true });

const periodIdParams = validate({ params: periodParamsSchema });

// Generation is the heaviest endpoint (full-workforce engine run); cap
// how often one client can trigger it. In-memory per instance, like the
// auth limiters — set TRUST_PROXY_HOPS correctly behind a proxy.
const generateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many generation requests, please try again later" },
});

/**
 * @swagger
 * tags:
 *   name: Schedule Periods
 *   description: Dated schedule periods (DRAFT → PUBLISHED), deterministic generation with per-role daily coverage minimums, and employee leave ranges. List endpoints accept ?page=&limit= (default page 1, limit 25, max limit 200) and return {data,total,page,limit}.
 */

/**
 * @swagger
 * /api/organizations/{organizationId}/schedule-periods:
 *   post:
 *     summary: Create a dated schedule period (DRAFT)
 *     tags: [Schedule Periods]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, startDate, endDate]
 *             properties:
 *               name: { type: string, example: "January 2027" }
 *               startDate: { type: string, format: date, example: "2027-01-01" }
 *               endDate: { type: string, format: date, example: "2027-01-31" }
 *     responses:
 *       201: { description: Period created }
 *       400: { description: Validation failed (end before start, or longer than 366 days) }
 *   get:
 *     summary: List schedule periods of your organization
 *     tags: [Schedule Periods]
 *     security: [{ bearerAuth: [] }]
 *     parameters: [{ in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }]
 *     responses:
 *       200: { description: Paginated periods ordered by startDate, with assignment counts }
 */
router.post("/", validate({ body: createPeriodSchema }), periodController.createPeriod);
router.get("/", periodController.listPeriods);

/**
 * @swagger
 * /api/organizations/{organizationId}/schedule-periods/{periodId}:
 *   get:
 *     summary: Get one schedule period
 *     tags: [Schedule Periods]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: periodId, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Period }
 *       404: { description: Period not found }
 *   patch:
 *     summary: Update a DRAFT period (name and/or dates)
 *     tags: [Schedule Periods]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: periodId, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string }
 *               startDate: { type: string, format: date }
 *               endDate: { type: string, format: date }
 *     responses:
 *       200: { description: Period updated }
 *       409: { description: Period is published }
 *   delete:
 *     summary: Delete a DRAFT period (and its assignments)
 *     tags: [Schedule Periods]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: periodId, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Period deleted }
 *       409: { description: Period is published }
 */
router.get("/:periodId", periodIdParams, periodController.getPeriod);
router.patch(
  "/:periodId",
  periodIdParams,
  validate({ body: updatePeriodSchema }),
  periodController.updatePeriod,
);
router.delete("/:periodId", periodIdParams, periodController.deletePeriod);

/**
 * @swagger
 * /api/organizations/{organizationId}/schedule-periods/{periodId}/generate:
 *   post:
 *     summary: Generate the period's assignments deterministically (replaces previous generated rows)
 *     tags: [Schedule Periods]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: periodId, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               minRestDaysPerWeek: { type: integer, minimum: 0, maximum: 6, default: 1, example: 1 }
 *               maxConsecutiveWorkDays: { type: integer, minimum: 1, maximum: 14, default: 6, example: 6 }
 *     responses:
 *       201: { description: Assignments generated }
 *       404: { description: No employees found }
 *       409: { description: Period is published }
 *       422: { description: Minimum per-day role coverage cannot be met (details list date/role/missing) }
 */
router.post(
  "/:periodId/generate",
  periodIdParams,
  generateLimiter,
  validate({ body: generatePeriodSchema }),
  periodController.generate,
);

/**
 * @swagger
 * /api/organizations/{organizationId}/schedule-periods/{periodId}/publish:
 *   post:
 *     summary: Publish a period (locks it against regeneration, edits and deletion)
 *     tags: [Schedule Periods]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: periodId, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Period published (idempotent) }
 *       404: { description: Period not found }
 */
router.post("/:periodId/publish", periodIdParams, periodController.publish);

/**
 * @swagger
 * /api/organizations/{organizationId}/schedule-periods/{periodId}/assignments:
 *   get:
 *     summary: List a period's assignments (WORK/REST per employee per day), optionally filtered by from/to dates
 *     tags: [Schedule Periods]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: organizationId, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: periodId, required: true, schema: { type: string, format: uuid } }
 *       - { in: query, name: from, schema: { type: string, format: date }, description: Inclusive start filter (YYYY-MM-DD), clipped to the period }
 *       - { in: query, name: to, schema: { type: string, format: date }, description: Inclusive end filter (YYYY-MM-DD), clipped to the period }
 *     responses:
 *       200: { description: Paginated assignments ordered by date }
 *       400: { description: Malformed from/to date }
 */
router.get("/:periodId/assignments", periodIdParams, periodController.listAssignments);

export default router;
