import {
  CLAIM_ABSENCE_NOT_PENALTY_NOTE,
  CLAIM_EVIDENCE_VERSION,
  CLAIM_RULE_VERDICT_CONFIDENCE,
} from "@/lib/constants/verification";
import { ClaimVerdict, ClaimVerdictSource } from "@/lib/enums/claims";
import { describeEvidenceCoverage } from "@/lib/helpers/verification/describe-evidence-coverage";
import type {
  AdjudicatedVerdict,
  ClaimEvidenceResult,
} from "@/lib/types/claims";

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
      describeEvidenceCoverage(input.evidence.coverage),
      CLAIM_ABSENCE_NOT_PENALTY_NOTE,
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
