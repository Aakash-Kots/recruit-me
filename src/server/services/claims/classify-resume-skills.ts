import { CLAIM_TYPES_NEVER_VERIFIABLE } from "@/lib/constants/claims";
import { MODEL_CLAIM_EXTRACTION } from "@/lib/constants/models";
import { LlmCallStage, ReasoningEffort } from "@/lib/enums/ai";
import {
  ClaimSourceKind,
  ClaimType,
  ClaimVerifiability,
} from "@/lib/enums/claims";
import { buildSkillClassificationMessages } from "@/lib/helpers/claims/build-skill-classification-messages";
import { normalizeSkillName } from "@/lib/helpers/resume/normalize-skill-name";
import { classifiedSkillsSchema } from "@/lib/schemas";
import type { ResolvedClaim } from "@/lib/types/claims";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import { buildClaimContentHash } from "@/server/services/claims/helpers";
import type { ResumeSkill } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClassifyResumeSkillsInput = {
  skills: ResumeSkill[];
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Turn a resume's skills section into claims. The model only labels: every
 * string on the row is copied from the skill itself, so there is no prose for
 * it to invent and no quote for it to hallucinate.
 */
export async function classifyResumeSkills(
  input: ClassifyResumeSkillsInput,
): Promise<ResolvedClaim[]> {
  if (input.skills.length === 0) return [];

  const completion = await createStructuredCompletion({
    model: MODEL_CLAIM_EXTRACTION,
    schema: classifiedSkillsSchema,
    schemaName: "classified_skills",
    stage: LlmCallStage.ResumeSkillClassification,
    reasoningEffort: ReasoningEffort.Low,
    messages: buildSkillClassificationMessages(
      input.skills.map((skill) => skill.name),
    ),
  });

  // Keyed on the normalized name so a model that returns "React.js" for "React"
  // still matches, and so a skill it invented outright matches nothing.
  const labels = new Map(
    completion.data.skills.map((skill) => [
      normalizeSkillName(skill.name),
      skill,
    ]),
  );

  // Iterating our own rows rather than the response is what guarantees one claim
  // per listed skill, whatever the model returned.
  return input.skills.map((skill) => {
    const label = labels.get(skill.normalizedName);
    const claimType = label?.claimType ?? ClaimType.Technology;

    return {
      contentHash: buildClaimContentHash({
        sourceKind: ClaimSourceKind.Skills,
        claimType,
        normalizedSubject: skill.normalizedName,
        assertedFrom: null,
        assertedUntil: null,
        isCurrent: false,
      }),
      resumeExperienceId: null,
      claimType,
      // An unclassified skill falls back to the middle label rather than the
      // strongest one: over-claiming verifiability is what produces false verdicts.
      verifiability: CLAIM_TYPES_NEVER_VERIFIABLE.includes(claimType)
        ? ClaimVerifiability.NotVerifiable
        : (label?.verifiability ?? ClaimVerifiability.PartiallyVerifiable),
      statement: `Lists ${skill.name} as a skill`,
      subject: skill.name,
      normalizedSubject: skill.normalizedName,
      sourceQuote: skill.name,
      // A skills-section claim states no period, which tells verification to
      // search the candidate's whole history rather than a window.
      assertedFrom: null,
      assertedUntil: null,
      isCurrent: false,
    };
  });
}
