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
