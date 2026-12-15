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

router.post("/", validate({ body: createPeriodSchema }), periodController.createPeriod);
router.get("/", periodController.listPeriods);

router.get("/:periodId", periodIdParams, periodController.getPeriod);
router.patch(
  "/:periodId",
  periodIdParams,
  validate({ body: updatePeriodSchema }),
  periodController.updatePeriod,
);
router.delete("/:periodId", periodIdParams, periodController.deletePeriod);

router.post(
  "/:periodId/generate",
  periodIdParams,
  generateLimiter,
  validate({ body: generatePeriodSchema }),
  periodController.generate,
);

router.post("/:periodId/publish", periodIdParams, periodController.publish);

router.get("/:periodId/assignments", periodIdParams, periodController.listAssignments);

export default router;
