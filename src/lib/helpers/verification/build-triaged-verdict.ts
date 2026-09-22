import {
  CLAIM_ABSENCE_NOT_PENALTY_NOTE,
  CLAIM_EVIDENCE_VERSION,
} from "@/lib/constants/verification";
import { ClaimVerdict, ClaimVerdictSource } from "@/lib/enums/claims";
import { describeEvidenceCoverage } from "@/lib/helpers/verification/describe-evidence-coverage";
import type {
  AdjudicatedVerdict,
  ClaimEvidenceResult,
  ClaimTriageSettlement,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildTriagedVerdictInput = {
  source: ClaimEvidenceResult;
  settlement: ClaimTriageSettlement;
  servingModel: string;
  servingProvider: string | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Templated because a decision model writes no prose, and a recruiter reads this
// verbatim beside the claim. Neither says more than the verdict itself implies.
/** The rationale shown for a verdict the pre-screen settled. */
function describeTriagedVerdict(input: BuildTriagedVerdictInput): string {
  const { claim, evidence } = input.source;

  if (input.settlement.verdict === ClaimVerdict.NotVerifiable) {
    return `No public repository or commit history could settle this claim about ${claim.subject} either way, so it was not judged against the candidate's GitHub.`;
  }

  return [
    `Nothing in the synced public GitHub history bears directly on ${claim.subject}.`,
    describeEvidenceCoverage(evidence.coverage),
    CLAIM_ABSENCE_NOT_PENALTY_NOTE,
  ].join(" ");
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Record a verdict the decision-model pre-screen settled, with nothing cited. */
export function buildTriagedVerdict(
  input: BuildTriagedVerdictInput,
): AdjudicatedVerdict {
  return {
    profileClaimId: input.source.claim.id,
    verdict: input.settlement.verdict,
    confidence: input.settlement.probability,
    rationale: describeTriagedVerdict(input),
    evidenceSnapshot: input.source.evidence,
    citedRepositoryIds: [],
    citedCommitIds: [],
    evidenceVersion: CLAIM_EVIDENCE_VERSION,
    verdictSource: ClaimVerdictSource.Classifier,
    modelId: input.servingModel,
    providerSlug: input.servingProvider,
  };
}
