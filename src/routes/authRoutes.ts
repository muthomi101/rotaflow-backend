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

/**
 * @swagger
 * tags:
 *   name: Auth
 *   description: Registration and login (creates an organization + ADMIN user)
 */

/**
 * @swagger
 * /api/auth/register:
 *   post:
 *     summary: Register a new organization and its first ADMIN user
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, email, password, nationalId, phoneNumber, organizationName, departmentName]
 *             properties:
 *               name: { type: string, example: "Jane Employer" }
 *               email: { type: string, format: email, example: "jane@example.com" }
 *               password: { type: string, minLength: 8, example: "strong-password" }
 *               nationalId: { type: string, example: "12345678" }
 *               phoneNumber: { type: string, example: "+254700000000" }
 *               organizationName: { type: string, example: "Acme Ltd" }
 *               departmentName: { type: string, example: "Operations" }
 *     responses:
 *       201: { description: Registered; returns token, user and organization }
 *       400: { description: Validation failed }
 *       409: { description: Email or national ID already registered }
 */
router.post(
  "/register",
  registerLimiter,
  validate({ body: registerSchema }),
  authController.register,
);

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     summary: Log in with email and password
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email: { type: string, format: email }
 *               password: { type: string }
 *     responses:
 *       200: { description: Returns token, user and organization }
 *       401: { description: Invalid credentials }
 */
router.post("/login", loginLimiter, validate({ body: loginSchema }), authController.login);

/**
 * @swagger
 * /api/auth/me:
 *   get:
 *     summary: Get the current user and their organization
 *     tags: [Auth]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Current user + organization }
 *       401: { description: Missing or invalid token }
 */
router.get("/me", requireAuth, authController.me);

/**
 * @swagger
 * /api/auth/change-password:
 *   post:
 *     summary: Change password (revokes all outstanding tokens, returns a fresh one)
 *     tags: [Auth]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [currentPassword, newPassword]
 *             properties:
 *               currentPassword: { type: string }
 *               newPassword: { type: string, minLength: 8 }
 *     responses:
 *       200: { description: Password changed; returns a new token }
 *       401: { description: Current password incorrect }
 */
router.post(
  "/change-password",
  requireAuth,
  validate({ body: changePasswordSchema }),
  authController.changePassword,
);

export default router;
