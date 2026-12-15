import { Prisma } from "../generated/prisma/client.js";
import type { NextFunction, Request, Response } from "express";

/** An error with an intended HTTP status. 4xx messages are safe to expose. */
export class HttpError extends Error {
  readonly status: number;
  readonly details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

type HttpErrorShape = Error & { status?: number };

/**
 * Central error handler. Maps known error classes to safe HTTP responses
 * and never leaks internal messages or stacks to clients. 5xx errors are
 * logged server-side with the request id for correlation.
 */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const requestId = res.locals.requestId as string | undefined;

  if (res.headersSent) {
    console.error(`[${requestId ?? "-"}] Error after response sent:`, err);
    return;
  }

  let status = 500;
  let message = "Internal server error";
  let details: unknown;

  if (err instanceof HttpError) {
    status = err.status;
    message = err.message;
    details = err.details;
  } else if (err instanceof SyntaxError && "body" in err) {
    // body-parser raises this for malformed JSON bodies.
    status = 400;
    message = "Malformed JSON in request body";
  } else if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case "P2002":
        status = 409;
        message = "A record with the same unique value already exists";
        break;
      case "P2025":
        status = 404;
        message = "The requested record was not found";
        break;
      case "P2003":
        status = 400;
        message = "Referenced record does not exist";
        break;
    }
  } else if (err instanceof Error) {
    const httpError = err as HttpErrorShape;
    if (typeof httpError.status === "number" && httpError.status >= 400 && httpError.status < 600) {
      status = httpError.status;
      if (status < 500) message = httpError.message;
    } else if ((err as { type?: string }).type === "entity.too.large") {
      status = 413;
      message = "Request body too large";
    }
  }

  if (status >= 500) {
    console.error(`[${requestId ?? "-"}] ${req.method} ${req.originalUrl} failed:`, err);
  }

  res.status(status).json({
    message,
    ...(details !== undefined ? { details } : {}),
    ...(requestId ? { requestId } : {}),
  });
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.path}` });
}
