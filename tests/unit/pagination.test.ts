import { describe, expect, it } from "vitest";

import { HttpError } from "../../src/middleware/errorHandler.js";
import { paginated, parsePagination } from "../../src/utils/pagination.js";

describe("parsePagination", () => {
  it("defaults to page 1, limit 25", () => {
    expect(parsePagination({})).toEqual({ page: 1, limit: 25, skip: 0 });
  });

  it("parses explicit page/limit and computes skip", () => {
    expect(parsePagination({ page: "3", limit: "10" })).toEqual({
      page: 3,
      limit: 10,
      skip: 20,
    });
  });

  it("accepts the maximum limit", () => {
    expect(parsePagination({ limit: "200" }).limit).toBe(200);
  });

  it.each([
    [{ limit: "0" }],
    [{ limit: "201" }],
    [{ page: "0" }],
    [{ page: "abc" }],
    [{ page: "-1" }],
    [{ page: "1.5" }],
    [{ limit: ["10", "20"] }],
  ])("rejects invalid query %j with 400", (query) => {
    try {
      parsePagination(query);
      expect.unreachable("expected HttpError");
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(400);
    }
  });
});

describe("paginated", () => {
  it("wraps data with totals and paging fields", () => {
    expect(paginated([1, 2], 42, { page: 2, limit: 2, skip: 2 })).toEqual({
      data: [1, 2],
      total: 42,
      page: 2,
      limit: 2,
    });
  });
});
