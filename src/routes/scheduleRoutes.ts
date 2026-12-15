import express from "express";
const router = express.Router();
import { generateMonthlySchedule } from "../controllers/scheduleController";

router.post(
  "/:employerId/schedule",
  (req, res, next) => {
    req.body.employerId = req.params.employerId;
    next();
  },
  generateMonthlySchedule,
);

export default router;
