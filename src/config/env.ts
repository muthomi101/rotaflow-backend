import { z } from "zod";

// Known placeholder values that must never sign tokens in production
// (the .env.example sample, the test-only default, and historical docs).
const JWT_PLACEHOLDERS = new Set([
  "supersecretkey",
  "test-secret-for-vitest-only",
  "replace-with-a-long-random-string",
  "changeme",
  "change-me",
  "secret",
  "your-secret-key",
  "your-secret",
]);

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    JWT_SECRET: z
      .string()
      .min(8, "JWT_SECRET must be at least 8 characters (use a long random value in production)"),
    // Number of trusted reverse-proxy hops in front of the app (0 = none /
    // direct exposure). Only set this when a proxy (e.g. Render's) really
    // is in front: it makes req.ip and rate limiting follow X-Forwarded-For.
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    // No hardcoded origins: deployed frontend URLs belong in the environment
    // (.env / hosting config), never in source. Empty = no cross-origin origins.
    CORS_ORIGINS: z.string().default(""),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV !== "production") return;
    if (JWT_PLACEHOLDERS.has(data.JWT_SECRET.toLowerCase())) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_SECRET"],
        message:
          "JWT_SECRET is a known placeholder value; generate a real secret (openssl rand -hex 32)",
      });
    } else if (data.JWT_SECRET.length < 32) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_SECRET"],
        message: "JWT_SECRET must be at least 32 characters in production (openssl rand -hex 32)",
      });
    }
  });

export type AppConfig = z.infer<typeof envSchema> & {
  corsOrigins: string[];
  trustProxyHops: number;
};

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return {
    ...parsed.data,
    trustProxyHops: parsed.data.TRUST_PROXY_HOPS,
    corsOrigins: parsed.data.CORS_ORIGINS.split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  };
}

export const env: AppConfig = loadEnv();
