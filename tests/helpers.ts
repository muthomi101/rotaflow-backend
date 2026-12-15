import type { Express } from "express";
import request from "supertest";

interface RegisterResponseBody {
  token: string;
  user: {
    id: string;
    email: string;
    role: string;
    organizationId: string;
  };
  organization: { id: string; name: string };
}

let counter = 0;

export interface RegisteredOrg {
  token: string;
  userId: string;
  organizationId: string;
  email: string;
  password: string;
}

/** Register a fresh organization + ADMIN user via the public API. */
export async function registerOrg(
  app: Express,
  overrides: { email?: string; password?: string; nationalId?: string } = {},
): Promise<RegisteredOrg> {
  counter += 1;
  const email = overrides.email ?? `user${counter}-${Date.now()}@example.com`;
  const password = overrides.password ?? "strong-password";
  const res = await request(app)
    .post("/api/auth/register")
    .send({
      name: "Jane Employer",
      email,
      password,
      nationalId: overrides.nationalId ?? `nat-${counter}-${Date.now()}`,
      phoneNumber: "+254700000000",
      organizationName: "Acme Ltd",
      departmentName: "Operations",
    });
  if (res.status !== 201) {
    throw new Error(`registerOrg failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  const body = res.body as RegisterResponseBody;
  return {
    token: body.token,
    userId: body.user.id,
    organizationId: body.organization.id,
    email,
    password,
  };
}

export function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}
