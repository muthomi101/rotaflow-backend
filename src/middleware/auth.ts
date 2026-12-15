import type { UserRole } from "../generated/prisma/client.js";
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";

import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { HttpError } from "./errorHandler.js";

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
  organizationId: string;
  tokenVersion: number;
}

/* eslint-disable @typescript-eslint/no-namespace -- Express Request augmentation requires the global Express namespace */
declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}
/* eslint-enable @typescript-eslint/no-namespace */

interface TokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  organizationId: string;
  tokenVersion: number;
}

export function signToken(user: AuthenticatedUser): string {
  const payload: TokenPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    organizationId: user.organizationId,
    tokenVersion: user.tokenVersion,
  };
  return jwt.sign(payload, env.JWT_SECRET, { algorithm: "HS256", expiresIn: "8h" });
}

/**
 * Verify the Bearer token and load the user from the database on every
 * request, so deactivation and tokenVersion bumps (password change)
 * revoke outstanding tokens immediately instead of at expiry.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.get("authorization");
    const [scheme, token] = header?.split(" ") ?? [];
    if (!token || scheme !== "Bearer") {
      throw new HttpError(401, "Authentication required");
    }

    let payload: TokenPayload;
    try {
      payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] }) as TokenPayload;
    } catch {
      throw new HttpError(401, "Invalid or expired token");
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        tokenVersion: true,
        organizationId: true,
      },
    });
    if (!user || !user.isActive || user.tokenVersion !== payload.tokenVersion) {
      throw new HttpError(401, "Invalid or expired token");
    }

    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId,
      tokenVersion: user.tokenVersion,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new HttpError(401, "Authentication required"));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new HttpError(403, "Insufficient permissions"));
      return;
    }
    next();
  };
}

/** Forbid access to any organization other than the caller's own. */
export function organizationScope(req: Request, _res: Response, next: NextFunction): void {
  const organizationId = req.params.organizationId;
  if (organizationId && req.user && organizationId !== req.user.organizationId) {
    next(new HttpError(403, "Access to another organization is forbidden"));
    return;
  }
  next();
}
