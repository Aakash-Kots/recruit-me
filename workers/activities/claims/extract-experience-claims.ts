import type { StoredClaimCounts } from "@/lib/types/claims";
import { extractClaims } from "@/server/services/claims/extract-claims";
import { storeProfileClaims } from "@/server/services/claims/store-profile-claims";
import { findResumeExperiences } from "@/server/services/resume/find-resume-experiences";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ExtractExperienceClaimsActivityInput = {
  candidateProfileId: string;
  resumeId: string;
  extractionRunId: string;
  experienceIds: string[];
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The rows are re-read here rather than carried from the loading step, so no
// Date ever crosses a step boundary and turns into a string on replay.
/** Decompose one batch of experiences into claims and write them. */
export async function executeExtractExperienceClaimsActivity(
  input: ExtractExperienceClaimsActivityInput,
): Promise<StoredClaimCounts> {
  try {
    const experiences = await findResumeExperiences({
      resumeId: input.resumeId,
      experienceIds: input.experienceIds,
    });

    const extracted = await extractClaims({ experiences });

    return await storeProfileClaims({
      candidateProfileId: input.candidateProfileId,
      resumeId: input.resumeId,
      extractionRunId: input.extractionRunId,
      experienceIds: experiences.map((experience) => experience.id),
      claims: extracted.claims,
      droppedCount: extracted.droppedCount,
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
