import express from "express";

import authRoutes from "./authRoutes";
import organizationRoutes from "./organizationRoutes";

const router = express.Router();

router.use("/auth", authRoutes);
router.use("/organizations", organizationRoutes);

export default router;
