import { HttpError } from "../middleware/errorHandler.js";

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 200;

export interface Pagination {
  page: number;
  limit: number;
  skip: number;
}

export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

function parsePositiveInt(value: unknown, name: "page" | "limit", fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    throw new HttpError(400, `Query parameter "${name}" must be a positive integer`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new HttpError(400, `Query parameter "${name}" must be a positive integer`);
  }
  return parsed;
}

/**
 * Parse ?page=&limit= from a query object. Defaults: page 1, limit 25;
 * limit is capped at 200 (larger values are a 400, not silently clamped,
 * so clients notice they are asking for too much).
 */
export function parsePagination(query: { page?: unknown; limit?: unknown }): Pagination {
  const page = parsePositiveInt(query.page, "page", 1);
  const limit = parsePositiveInt(query.limit, "limit", DEFAULT_PAGE_SIZE);
  if (limit > MAX_PAGE_SIZE) {
    throw new HttpError(400, `Query parameter "limit" must be between 1 and ${MAX_PAGE_SIZE}`);
  }
  return { page, limit, skip: (page - 1) * limit };
}

export function paginated<T>(data: T[], total: number, pagination: Pagination): Paginated<T> {
  return { data, total, page: pagination.page, limit: pagination.limit };
}
