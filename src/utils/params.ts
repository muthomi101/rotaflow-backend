/**
 * Express 5 types route params as `string | string[]` (arrays arise from
 * wildcard segments). Our routes use plain named segments, so coerce to
 * the first value to keep downstream types honest `string`s.
 */
export function paramValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}
