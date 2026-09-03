import { MODEL_CLAIM_ADJUDICATION } from "@/lib/constants/models";
import {
  CLAIM_EVIDENCE_VERSION,
  CLAIM_VERDICTS_REQUIRING_CITATION,
} from "@/lib/constants/verification";
import { LlmCallStage, ReasoningEffort } from "@/lib/enums/ai";
import { ClaimVerdictSource } from "@/lib/enums/claims";
import { ClaimCitationError } from "@/lib/errors/claims";
import { ValidationError } from "@/lib/errors/common";
import { buildClaimAdjudicationMessages } from "@/lib/helpers/verification/build-claim-adjudication-messages";
import { buildUnsupportedVerdict } from "@/lib/helpers/verification/build-unsupported-verdict";
import { resolveAdjudicationCitations } from "@/lib/helpers/verification/resolve-adjudication-citations";
import { claimAdjudicationSchema } from "@/lib/schemas";
import type {
  AdjudicatedVerdict,
  ClaimEvidenceResult,
} from "@/lib/types/claims";
import { createStructuredCompletion } from "@/server/ai/structured-completion";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Judge one claim against the evidence it was handed. High reasoning effort is
 * deliberate: this verdict is the product, and a recruiter reads it verbatim.
 */
export async function adjudicateClaim(
  input: ClaimEvidenceResult,
): Promise<AdjudicatedVerdict> {
  // Citations can only name rows the bundle rendered, so with none of either
  // every verdict requiring one is unreachable and only `unsupported` is left.
  if (
    input.evidence.repositories.length === 0 &&
    input.evidence.commits.length === 0
  ) {
    return buildUnsupportedVerdict(input);
  }

  const completion = await createStructuredCompletion({
    model: MODEL_CLAIM_ADJUDICATION,
    schema: claimAdjudicationSchema,
    schemaName: "claim_adjudication",
    stage: LlmCallStage.ClaimAdjudication,
    reasoningEffort: ReasoningEffort.High,
    // The rubric leads and carries no candidate data, which is what lets the
    // provider serve it from a cached prefix on every call after the first.
    messages: buildClaimAdjudicationMessages(input),
  });

  const { verdict, confidence, rationale } = completion.data;

  if (!Number.isFinite(confidence)) {
    throw new ValidationError(
      `Claim ${input.claim.id} returned a non-numeric confidence`,
    );
  }

  const citations = resolveAdjudicationCitations({
    repositoryNumbers: completion.data.citedRepositoryNumbers,
    commitNumbers: completion.data.citedCommitNumbers,
    evidence: input.evidence,
  });

  // The schema already rejected an empty citation list, so an empty result here
  // means the numbers pointed at rows never in the bundle. An uncited verdict is
  // unusable, and an uncited `contradicted` has real cost to a real person.
  if (
    CLAIM_VERDICTS_REQUIRING_CITATION.includes(verdict) &&
    citations.repositoryIds.length + citations.commitIds.length === 0
  ) {
    throw new ClaimCitationError(
      `Claim ${input.claim.id} returned ${verdict} citing ${citations.droppedRefCount} references that resolve to nothing`,
    );
  }

  return {
    profileClaimId: input.claim.id,
    verdict,
    // Clamped rather than re-prompted: the ordering is what scoring reads, and
    // a model that emitted 95 for 0.95 has still ranked the claim at the top.
    confidence: Math.min(1, Math.max(0, confidence)),
    rationale,
    evidenceSnapshot: input.evidence,
    citedRepositoryIds: citations.repositoryIds,
    citedCommitIds: citations.commitIds,
    evidenceVersion: CLAIM_EVIDENCE_VERSION,
    verdictSource: ClaimVerdictSource.Model,
    modelId: completion.servingModel,
    providerSlug: completion.servingProvider,
  };
}
