import cors from "cors";
import express, { type Express, type RequestHandler } from "express";
import { randomUUID } from "node:crypto";

import { env, type AppConfig } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import routes from "./routes/index.js";
import { setupDocs } from "./openapi/setupDocs.js";

const READY_TIMEOUT_MS = 2_000;

async function isDatabaseReady(): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  try {
    const query = prisma.$queryRaw`SELECT 1`;
    // Avoid an unhandled rejection if the query settles after the race times out.
    void query.catch(() => undefined);
    await Promise.race([
      query,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error("Database readiness check timed out")),
          READY_TIMEOUT_MS,
        );
      }),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const liveHandler: RequestHandler = (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
};

const readyHandler: RequestHandler = async (_req, res) => {
  const ready = await isDatabaseReady();
  res.status(ready ? 200 : 503).json({
    status: ready ? "ready" : "not_ready",
    db: ready ? "up" : "down",
    timestamp: new Date().toISOString(),
  });
};

/**
 * Build the Express application without starting a listener, so tests can
 * exercise it directly with supertest. (The `/health` route is a back-compat
 * alias of `/health/ready`.)
 */
export function createApp(config: AppConfig = env): Express {
  const app = express();
  app.disable("x-powered-by");
  if (config.trustProxyHops > 0) {
    app.set("trust proxy", config.trustProxyHops);
  }

  app.use((_req, res, next) => {
    res.locals.requestId = randomUUID();
    res.setHeader("x-request-id", res.locals.requestId as string);
    next();
  });

  // Minimal API security headers (hand-rolled rather than helmet so the
  // dev Swagger UI's inline assets are not blocked by a default CSP).
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-site");
    if (config.NODE_ENV === "production") {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });

  app.use((req, res, next) => {
    const requestHost = req.get("host");
    // Same-origin requests (e.g. the Scalar docs at /api-reference calling
    // this API) are always allowed, on any host/port the app is served from.
    // Cross-origin requests must be listed in CORS_ORIGINS (environment only).
    const isSameOrigin = (origin: string | undefined): boolean => {
      if (!origin || !requestHost) return false;
      try {
        return new URL(origin).host === requestHost;
      } catch {
        return false;
      }
    };

    cors({
      origin: (origin, callback) => {
        if (!origin || isSameOrigin(origin) || config.corsOrigins.includes(origin)) {
          callback(null, true);
        } else {
          const err = new Error("Not allowed by CORS") as Error & {
            status?: number;
          };
          err.status = 403;
          callback(err);
        }
      },
      credentials: true,
    })(req, res, next);
  });

  app.use(express.json());

  app.get("/health/live", liveHandler);
  app.get("/health/ready", readyHandler);
  app.get("/health", readyHandler);

  app.use("/api", routes);

  setupDocs(app);

  app.get("/", (_req, res) => {
    res.send("Rotaflow backend is running.");
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
