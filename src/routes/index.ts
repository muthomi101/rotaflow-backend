import express from "express";
const router = express.Router();

import employerRoutes from "./employerRoutes";
import employeeRoutes from "./employeeRoutes";
import roleRoutes from "./roleRoutes";
import scheduleRoutes from "./scheduleRoutes";

// Employers routes
router.use("/employers", employerRoutes);

// Employees routes nested under employerId param
router.use("/employers/:employerId/employees", employeeRoutes);

// Roles routes nested under employerId param
router.use("/employers/:employerId/roles", roleRoutes);

//schedu routes
router.use("/employers", scheduleRoutes);

export default router;
