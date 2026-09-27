import type { AiCollaborationDigest } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Every evidence key a digest's items cite, across all of its lists. */
export function listAiCollaborationDigestCitations(digest: AiCollaborationDigest): string[] {
  return [
    ...digest.asks,
    ...digest.checks,
    ...digest.overrides,
    ...digest.failures,
    ...digest.injectionNotes,
  ].flatMap((item) => item.citations);
}
