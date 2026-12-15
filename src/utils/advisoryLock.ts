import type { Prisma } from "../generated/prisma/client.js";

/**
 * Per-organization advisory lock, held to transaction end. Serializes
 * check-then-write sequences per organization (period overlap checks,
 * last-admin guard) so concurrent calls cannot both pass the check.
 */
export async function lockOrganizationAdvisory(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<void> {
  // $executeRaw, not $queryRaw: the function returns void, which Prisma
  // cannot deserialize as a result column.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${organizationId})::bigint)`;
}
