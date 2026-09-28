import {
  CODE_REVIEW_MAX_LIVE_SANDBOXES,
  CODE_REVIEW_RESERVED_SANDBOX_PREFIX,
} from "@/lib/constants/code-review";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether another review VM fits beside the live and reserved ones already counted. */
export function hasCodeReviewCapacity(liveSandboxCount: number): boolean {
  return liveSandboxCount < CODE_REVIEW_MAX_LIVE_SANDBOXES;
}

/** The provider_sandbox_id a batch stamps on its runs while it holds capacity without a VM. */
export function toReservedSandboxId(batchId: string): string {
  return `${CODE_REVIEW_RESERVED_SANDBOX_PREFIX}${batchId}`;
}

/** The distinct real E2B ids among stored provider_sandbox_id values, skipping nulls and reservations. */
export function listRealReviewSandboxIds(
  providerSandboxIds: readonly (string | null)[],
): string[] {
  return [
    ...new Set(
      providerSandboxIds.filter(
        (id): id is string =>
          id !== null && !id.startsWith(CODE_REVIEW_RESERVED_SANDBOX_PREFIX),
      ),
    ),
  ];
}
