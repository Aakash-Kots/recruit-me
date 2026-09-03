import type { ExportedClaimEvidence } from "@/lib/types/bakeoff";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The evidence bundle is forwarded by reference and never re-keyed: writing it
// verbatim is the whole reason a fixture replays to a byte-identical prompt, and
// any normalization here would be the regression the round-trip test exists for.
/**
 * Render one exported adjudication as an unlabelled draft. Dates become ISO
 * strings, and the verdict production reached becomes a labelling aid only.
 */
export function toAdjudicationFixtureDraft(
  exported: ExportedClaimEvidence,
): Record<string, unknown> {
  const { claim, evidence, producedVerdict } = exported;

  return {
    // Sorts the file into verdict groups and stays readable in a matrix row. The
    // author may rename it; only claim.id is load-bearing.
    id: `${producedVerdict}-${claim.claimType}-${claim.id.slice(0, 8)}`,
    claim: {
      id: claim.id,
      claimType: claim.claimType,
      statement: claim.statement,
      subject: claim.subject,
      normalizedSubject: claim.normalizedSubject,
      assertedFromIso: claim.assertedFrom?.toISOString() ?? null,
      assertedUntilIso: claim.assertedUntil?.toISOString() ?? null,
      isCurrent: claim.isCurrent,
    },
    evidence,
    expectedVerdict: null,
    acceptableVerdicts: [],
    groundTruthNote: "",
    producedVerdict,
  };
}
