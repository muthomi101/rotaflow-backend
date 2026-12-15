import type { NextFunction, Request, Response } from "express";
import { z } from "zod";

import { HttpError } from "./errorHandler.js";

interface SchemaLike {
  parse: (data: unknown) => unknown;
}

/**
 * Validate request params/body with a Zod schema, replacing them with the
 * parsed (typed, stripped) values. Validation failures become a 400
 * HttpError with per-field details, handled centrally.
 */
export function validate(schemas: { body?: SchemaLike; params?: SchemaLike }) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (schemas.params) {
        const parsed = schemas.params.parse(req.params) as Record<string, string>;
        Object.assign(req.params, parsed);
      }
      if (schemas.body) {
        req.body = schemas.body.parse(req.body ?? {});
      }
      next();
    } catch (err) {
      if (err instanceof z.ZodError) {
        next(
          new HttpError(
            400,
            "Validation failed",
            err.issues.map((issue) => ({
              path: issue.path.join("."),
              message: issue.message,
            })),
          ),
        );
        return;
      }
      next(err);
    }
  };
}
