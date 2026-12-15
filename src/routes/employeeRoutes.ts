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

router.post("/", validate({ body: createEmployeeSchema }), employeeController.createEmployee);
router.get("/", employeeController.getEmployees);

router.get("/:id", idParams, employeeController.getEmployeeById);
router.put(
  "/:id",
  idParams,
  validate({ body: updateEmployeeSchema }),
  employeeController.updateEmployee,
);
router.delete("/:id", idParams, employeeController.deleteEmployee);

router.post(
  "/:id/availabilities",
  idParams,
  validate({ body: createAvailabilitySchema }),
  availabilityController.createAvailability,
);
router.get("/:id/availabilities", idParams, availabilityController.listAvailabilities);

router.delete(
  "/:id/availabilities/:availabilityId",
  validate({ params: availabilityItemParamsSchema }),
  availabilityController.deleteAvailability,
);

export default router;
