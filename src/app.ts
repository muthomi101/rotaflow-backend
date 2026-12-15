import cors from "cors";
import express, { type Express } from "express";

import { env, type AppConfig } from "./config/env";
import routes from "./routes";
import { setupSwagger } from "./swagger/swagger";

/**
 * Build the Express application without starting a listener or touching
 * the database, so tests can exercise it directly with supertest.
 */
export function createApp(config: AppConfig = env): Express {
  const app = express();

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || config.corsOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(new Error("Not allowed by CORS"));
        }
      },
      credentials: true,
    }),
  );

  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  app.use("/api", routes);

  setupSwagger(app);

  app.get("/", (_req, res) => {
    res.send("Rotaflow backend is running.");
  });

  return app;
}
