import swaggerJsdoc from "swagger-jsdoc";
import swaggerUi from "swagger-ui-express";
import path from "path";
import { fileURLToPath } from "url";
import type { Express } from "express";

import type { AppConfig } from "../config/env.js";

// ESM has no __dirname; derive it from the module URL. Works in both tsx
// dev (src/swagger) and the compiled dist/swagger output.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Rotaflow API",
      version: "1.0.0",
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
      },
    },
  },
  // Route files live in src/routes during development (tsx) and in
  // dist/routes after compilation — scan both extensions.
  apis: [
    path.join(__dirname, "../routes/*.ts"),
    path.join(__dirname, "../routes/*.js"),
    path.join(__dirname, "schema.ts"),
    path.join(__dirname, "schema.js"),
  ],
};

const specs = swaggerJsdoc(options);

export function setupSwagger(app: Express, config: AppConfig): void {
  // API docs are a development aid: never expose the full API surface
  // (and an unauthenticated UI) in production.
  if (config.NODE_ENV === "production") return;
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(specs));
}
