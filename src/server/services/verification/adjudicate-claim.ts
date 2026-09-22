import {
  MODEL_CLAIM_ADJUDICATION,
  MODEL_CLAIM_ADJUDICATION_ESCALATION,
  MODEL_CLAIM_TRIAGE,
} from "@/lib/constants/models";
import {
  CLAIM_EVIDENCE_VERSION,
  CLAIM_VERDICTS_REQUIRING_CITATION,
} from "@/lib/constants/verification";
import { LlmCallStage, ReasoningEffort } from "@/lib/enums/ai";
import { ClaimVerdict, ClaimVerdictSource } from "@/lib/enums/claims";
import { ClaimCitationError } from "@/lib/errors/claims";
import { ValidationError } from "@/lib/errors/common";
import {
  buildClaimAdjudicationMessages,
  buildClaimTriageRequest,
} from "@/lib/helpers/verification/build-claim-adjudication-messages";
import { buildTriagedVerdict } from "@/lib/helpers/verification/build-triaged-verdict";
import { buildUnsupportedVerdict } from "@/lib/helpers/verification/build-unsupported-verdict";
import { readClaimTriageSettlement } from "@/lib/helpers/verification/read-claim-triage-settlement";
import { resolveAdjudicationCitations } from "@/lib/helpers/verification/resolve-adjudication-citations";
import { claimAdjudicationSchema } from "@/lib/schemas";
import type { CompletionMessage } from "@/lib/types/ai";
import type {
  AdjudicatedVerdict,
  ClaimEvidenceResult,
} from "@/lib/types/claims";
import { createChoiceDecision } from "@/server/ai/decision-completion";
import { createStructuredCompletion } from "@/server/ai/structured-completion";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AdjudicateWithModelInput = {
  source: ClaimEvidenceResult;
  messages: CompletionMessage[];
  model: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Swallows every failure: the pre-screen exists only to save a completion, so a
// broken one must cost that saving and nothing else — never a verdict.
/** Let the decision model settle a claim that needs no citation, or defer. */
async function triageClaim(
  source: ClaimEvidenceResult,
): Promise<AdjudicatedVerdict | null> {
  try {
    const decision = await createChoiceDecision({
      model: MODEL_CLAIM_TRIAGE,
      stage: LlmCallStage.ClaimTriage,
      ...buildClaimTriageRequest(source),
    });
    const settlement = readClaimTriageSettlement(decision.answer);
    if (settlement === null) return null;

    return buildTriagedVerdict({
      source,
      settlement,
      servingModel: decision.servingModel,
      servingProvider: decision.servingProvider,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error(
      `[adjudicate-claim] triage failed for claim ${source.claim.id}, adjudicating instead: ${reason}`,
    );
    return null;
  }
}

// High reasoning effort on both tiers: one variable changes at a time, and this
// verdict is the product rather than a step on the way to it.
/** Buy one verdict from one model and resolve its citations against the bundle. */
async function adjudicateWithModel(
  input: AdjudicateWithModelInput,
): Promise<AdjudicatedVerdict> {
  const completion = await createStructuredCompletion({
    model: input.model,
    schema: claimAdjudicationSchema,
    schemaName: "claim_adjudication",
    stage: LlmCallStage.ClaimAdjudication,
    reasoningEffort: ReasoningEffort.High,
    // The rubric leads and carries no candidate data, so every call sends an
    // identical prefix, which one of the three routable endpoints does cache.
    messages: input.messages,
  });

  const { verdict, confidence, rationale } = completion.data;

  if (!Number.isFinite(confidence)) {
    throw new ValidationError(
      `Claim ${input.source.claim.id} returned a non-numeric confidence`,
    );
  }

  const citations = resolveAdjudicationCitations({
    repositoryNumbers: completion.data.citedRepositoryNumbers,
    commitNumbers: completion.data.citedCommitNumbers,
    evidence: input.source.evidence,
  });

  // The schema already rejected an empty citation list, so an empty result here
  // means the numbers pointed at rows never in the bundle. An uncited verdict is
  // unusable, and an uncited `contradicted` has real cost to a real person.
  if (
    CLAIM_VERDICTS_REQUIRING_CITATION.includes(verdict) &&
    citations.repositoryIds.length + citations.commitIds.length === 0
  ) {
    throw new ClaimCitationError(
      `Claim ${input.source.claim.id} returned ${verdict} citing ${citations.droppedRefCount} references that resolve to nothing`,
    );
  }

  return {
    profileClaimId: input.source.claim.id,
    verdict,
    // Clamped rather than re-prompted: the ordering is what scoring reads, and
    // a model that emitted 95 for 0.95 has still ranked the claim at the top.
    confidence: Math.min(1, Math.max(0, confidence)),
    rationale,
    evidenceSnapshot: input.source.evidence,
    citedRepositoryIds: citations.repositoryIds,
    citedCommitIds: citations.commitIds,
    evidenceVersion: CLAIM_EVIDENCE_VERSION,
    verdictSource: ClaimVerdictSource.Model,
    modelId: completion.servingModel,
    providerSlug: completion.servingProvider,
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Judge one claim against the evidence it was handed: settled cheaply where no
 * citation is needed, escalating a contradiction before it may penalise anyone.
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

  const triaged = await triageClaim(input);
  if (triaged !== null) return triaged;

  const messages = buildClaimAdjudicationMessages(input);
  const adjudicated = await adjudicateWithModel({
    source: input,
    messages,
    model: MODEL_CLAIM_ADJUDICATION,
  });
  if (adjudicated.verdict !== ClaimVerdict.Contradicted) return adjudicated;

  // Asymmetric on purpose: a contradiction tier two disagrees with is caught,
  // while one tier one missed only costs a penalty, which costs nobody anything.
  return adjudicateWithModel({
    source: input,
    messages,
    model: MODEL_CLAIM_ADJUDICATION_ESCALATION,
  });
}
