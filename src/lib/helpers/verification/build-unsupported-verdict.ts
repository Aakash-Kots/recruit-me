import {
  CLAIM_EVIDENCE_VERSION,
  CLAIM_RULE_VERDICT_CONFIDENCE,
} from "@/lib/constants/verification";
import { ClaimVerdict, ClaimVerdictSource } from "@/lib/enums/claims";
import type {
  AdjudicatedVerdict,
  ClaimEvidenceResult,
  GithubEvidenceCoverage,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Say what was searched, so "none found" is not read as "nothing exists". */
function describeCoverage(coverage: GithubEvidenceCoverage): string {
  const searched = `${coverage.evidenceRepositoryCount} public, non-fork ${coverage.evidenceRepositoryCount === 1 ? "repository was" : "repositories were"} searched, covering ${coverage.includedCommitCount} authored commits.`;

  // A repository whose history was never fetched holds unknown evidence, not
  // absent evidence, and the difference decides whether this verdict can move.
  const gaps = [
    coverage.commitUnsyncedRepositoryCount > 0
      ? `${coverage.commitUnsyncedRepositoryCount} of them had no commit history fetched`
      : null,
    coverage.repositoryListTruncated
      ? "the repository listing itself was truncated"
      : null,
  ].filter((gap): gap is string => gap !== null);

  if (gaps.length === 0) return searched;
  return `${searched} Coverage is incomplete: ${gaps.join(", and ")}.`;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Settle a claim whose bundle held nothing citable. Every verdict but this one
 * requires a citation, so a completion could only ever have returned the same
 * answer at the price of a high-reasoning call.
 */
export function buildUnsupportedVerdict(
  input: ClaimEvidenceResult,
): AdjudicatedVerdict {
  return {
    profileClaimId: input.claim.id,
    verdict: ClaimVerdict.Unsupported,
    confidence: CLAIM_RULE_VERDICT_CONFIDENCE,
    // A recruiter reads this verbatim, so it closes on the rubric's own rule
    // that absence is the expected case rather than a mark against anyone.
    rationale: [
      `No public repository or commit in the synced GitHub history matches ${input.claim.subject}.`,
      describeCoverage(input.evidence.coverage),
      "Absence of public evidence is not evidence against the claim — most professional work is private.",
    ].join(" "),
    evidenceSnapshot: input.evidence,
    citedRepositoryIds: [],
    citedCommitIds: [],
    evidenceVersion: CLAIM_EVIDENCE_VERSION,
    verdictSource: ClaimVerdictSource.Rule,
    modelId: null,
    providerSlug: null,
  };
}
