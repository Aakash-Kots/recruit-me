import {
  CLAIM_EXTRACTION_TIMEOUT_MS,
  CLAIM_SOURCE_TEXT_CHAR_LIMIT,
  CLAIM_TYPES_NEVER_VERIFIABLE,
} from "@/lib/constants/claims";
import { MODEL_CLAIM_EXTRACTION } from "@/lib/constants/models";
import { LlmCallStage, ReasoningEffort } from "@/lib/enums/ai";
import { ClaimSourceKind, ClaimVerifiability } from "@/lib/enums/claims";
import { buildClaimExtractionMessages } from "@/lib/helpers/claims/build-claim-extraction-messages";
import { groundExtractedClaims } from "@/lib/helpers/claims/ground-extracted-claims";
import { normalizeSkillName } from "@/lib/helpers/resume/normalize-skill-name";
import { extractedClaimsSchema } from "@/lib/schemas";
import type {
  ClaimExtractionExperience,
  ClaimGroundingOutcome,
  ResolvedClaim,
} from "@/lib/types/claims";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import {
  buildClaimContentHash,
  toDistinctClaims,
} from "@/server/services/claims/helpers";
import type { ResumeExperience } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ExtractClaimsInput = {
  experiences: ResumeExperience[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The title carries the seniority claim, so it must be part of the text quotes
// are checked against, not just the description.
/** Flatten one experience into the text the model reads and quotes from. */
function toExtractionExperience(
  experience: ResumeExperience,
): ClaimExtractionExperience {
  const sourceText = [
    experience.title,
    experience.companyName,
    experience.description ?? "",
  ]
    .filter((part) => part.length > 0)
    .join("\n")
    .slice(0, CLAIM_SOURCE_TEXT_CHAR_LIMIT);

  return {
    id: experience.id,
    sourceText,
    assertedFrom: experience.startedOn,
    assertedUntil: experience.endedOn,
    isCurrent: experience.isCurrent,
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Decompose one batch of experiences into atomic claims, discarding any the
 * resume text does not support. High reasoning effort is deliberate: this runs
 * offline and decomposition quality gates every downstream verdict.
 */
export async function extractClaims(
  input: ExtractClaimsInput,
): Promise<ClaimGroundingOutcome> {
  const prepared = input.experiences.map(toExtractionExperience);

  const completion = await createStructuredCompletion({
    model: MODEL_CLAIM_EXTRACTION,
    schema: extractedClaimsSchema,
    schemaName: "extracted_claims",
    stage: LlmCallStage.ClaimExtraction,
    reasoningEffort: ReasoningEffort.High,
    timeoutMs: CLAIM_EXTRACTION_TIMEOUT_MS,
    messages: buildClaimExtractionMessages(
      prepared.map((experience) => experience.sourceText),
    ),
  });

  // A number outside the batch cannot be attributed to any experience, so the
  // claim's dates and its grounding text are both unknowable. Drop it.
  const resolved = completion.data.claims.flatMap<ResolvedClaim>((claim) => {
    const experience = prepared[claim.experienceNumber - 1];
    if (!experience) return [];

    const normalizedSubject = normalizeSkillName(claim.subject);

    return [
      {
        contentHash: buildClaimContentHash({
          sourceKind: ClaimSourceKind.Experience,
          claimType: claim.claimType,
          normalizedSubject,
          assertedFrom: experience.assertedFrom,
          assertedUntil: experience.assertedUntil,
          isCurrent: experience.isCurrent,
        }),
        resumeExperienceId: experience.id,
        claimType: claim.claimType,
        verifiability: CLAIM_TYPES_NEVER_VERIFIABLE.includes(claim.claimType)
          ? ClaimVerifiability.NotVerifiable
          : claim.verifiability,
        statement: claim.statement,
        subject: claim.subject,
        normalizedSubject,
        sourceQuote: claim.sourceQuote,
        assertedFrom: experience.assertedFrom,
        assertedUntil: experience.assertedUntil,
        isCurrent: experience.isCurrent,
      },
    ];
  });

  const grounded = groundExtractedClaims({
    claims: resolved,
    sourceTextByExperienceId: Object.fromEntries(
      prepared.map((experience) => [experience.id, experience.sourceText]),
    ),
    emittedCount: completion.data.claims.length,
  });
  const claims = toDistinctClaims(grounded.claims);

  return {
    claims,
    droppedCount: completion.data.claims.length - claims.length,
  };
}
