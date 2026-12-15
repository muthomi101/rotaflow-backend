import express from "express";
import { rateLimit } from "express-rate-limit";

import * as authController from "../controllers/authController.js";
import { requireAuth } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { changePasswordSchema, loginSchema, registerSchema } from "../validation/schemas.js";

const router = express.Router();

const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many registration attempts, please try again later" },
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many login attempts, please try again later" },
});

router.post(
  "/register",
  registerLimiter,
  validate({ body: registerSchema }),
  authController.register,
);

router.post("/login", loginLimiter, validate({ body: loginSchema }), authController.login);

router.get("/me", requireAuth, authController.me);

router.post(
  "/change-password",
  requireAuth,
  validate({ body: changePasswordSchema }),
  authController.changePassword,
);

export default router;
