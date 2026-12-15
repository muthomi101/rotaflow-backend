import bcrypt from "bcryptjs";

import { prisma } from "../config/prisma.js";
import { signToken, type AuthenticatedUser } from "../middleware/auth.js";
import { HttpError } from "../middleware/errorHandler.js";
import type { ChangePasswordBody, LoginBody, RegisterBody } from "../validation/schemas.js";

export const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  organizationId: true,
  createdAt: true,
  updatedAt: true,
} as const;

const BCRYPT_ROUNDS = 10;

// Hash of a throwaway dummy password (not a credential). Login compares
// against it for unknown/inactive accounts so response timing does not
// reveal whether an email is registered.
const DUMMY_PASSWORD_HASH = "$2b$10$/QWYUoULx6Q4yQjXaG9SLedRQZvnbS2W.eFs0HhyPyYnwEqPzMi92";

function toAuthenticatedUser(user: {
  id: string;
  email: string;
  role: AuthenticatedUser["role"];
  organizationId: string;
  tokenVersion: number;
}): AuthenticatedUser {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    organizationId: user.organizationId,
    tokenVersion: user.tokenVersion,
  };
}

/** Create an organization together with its first ADMIN user. */
export async function register(input: RegisterBody) {
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  const { organization, user } = await prisma.$transaction(async (tx) => {
    const organization = await tx.organization.create({
      data: {
        name: input.organizationName,
        nationalId: input.nationalId,
        phoneNumber: input.phoneNumber,
        email: input.email,
        departmentName: input.departmentName,
      },
    });
    const user = await tx.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        role: "ADMIN",
        organizationId: organization.id,
      },
      select: publicUserSelect,
    });
    return { organization, user };
  });

  const token = signToken({ ...user, tokenVersion: 0 });
  return { token, user, organization };
}

export async function login(input: LoginBody) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: {
      ...publicUserSelect,
      passwordHash: true,
      tokenVersion: true,
    },
  });

  if (!user || !user.isActive) {
    // Burn a bcrypt compare anyway: missing/inactive accounts must not be
    // distinguishable from a wrong password by response timing.
    await bcrypt.compare(input.password, DUMMY_PASSWORD_HASH);
    throw new HttpError(401, "Invalid credentials");
  }
  const matches = await bcrypt.compare(input.password, user.passwordHash);
  if (!matches) {
    throw new HttpError(401, "Invalid credentials");
  }

  const organization = await prisma.organization.findUniqueOrThrow({
    where: { id: user.organizationId },
  });
  const { passwordHash: _hash, tokenVersion: _tokenVersion, ...publicUser } = user;
  return {
    token: signToken(toAuthenticatedUser(user)),
    user: publicUser,
    organization,
  };
}

/** Rotate the password and revoke all outstanding tokens (tokenVersion bump). */
export async function changePassword(userId: string, input: ChangePasswordBody) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      role: true,
      organizationId: true,
      tokenVersion: true,
      passwordHash: true,
    },
  });

  const matches = await bcrypt.compare(input.currentPassword, user.passwordHash);
  if (!matches) {
    throw new HttpError(401, "Current password is incorrect");
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      passwordHash: await bcrypt.hash(input.newPassword, BCRYPT_ROUNDS),
      tokenVersion: { increment: 1 },
    },
    select: {
      id: true,
      email: true,
      role: true,
      organizationId: true,
      tokenVersion: true,
    },
  });

  return { token: signToken(toAuthenticatedUser(updated)) };
}

export async function getProfile(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: publicUserSelect,
  });
  if (!user) throw new HttpError(401, "Invalid or expired token");
  const organization = await prisma.organization.findUniqueOrThrow({
    where: { id: user.organizationId },
  });
  return { user, organization };
}
