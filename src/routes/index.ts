import express from "express";

import authRoutes from "./authRoutes.js";
import organizationRoutes from "./organizationRoutes.js";

const router = express.Router();

router.use("/auth", authRoutes);
router.use("/organizations", organizationRoutes);

export default router;
