import { Scalar } from "@scalar/express-api-reference";
import type { Express } from "express";

import { openApiSpec } from "./spec.js";

/**
 * Serve the OpenAPI document at /openapi.json and render it with Scalar
 * at /api-reference. The legacy Swagger UI path (/api-docs) redirects
 * to the new location so existing links keep working.
 */
export function setupDocs(app: Express): void {
  app.get("/openapi.json", (_req, res) => {
    res.json(openApiSpec);
  });

  app.use(
    "/api-reference",
    Scalar({
      url: "/openapi.json",
    }),
  );

  app.get("/api-docs", (_req, res) => {
    res.redirect(301, "/api-reference");
  });
}
