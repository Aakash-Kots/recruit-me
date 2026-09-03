import type { StoredClaimCounts } from "@/lib/types/claims";
import { classifyResumeSkills } from "@/server/services/claims/classify-resume-skills";
import { storeProfileClaims } from "@/server/services/claims/store-profile-claims";
import { findResumeSkills } from "@/server/services/resume/find-resume-skills";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ExtractSkillClaimsActivityInput = {
  candidateProfileId: string;
  resumeId: string;
  extractionRunId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Turn the resume's skills section into claims and write them. */
export async function executeExtractSkillClaimsActivity(
  input: ExtractSkillClaimsActivityInput,
): Promise<StoredClaimCounts> {
  try {
    const skills = await findResumeSkills({ resumeId: input.resumeId });
    const claims = await classifyResumeSkills({ skills });

    return await storeProfileClaims({
      candidateProfileId: input.candidateProfileId,
      resumeId: input.resumeId,
      extractionRunId: input.extractionRunId,
      experienceIds: null,
      claims,
      droppedCount: 0,
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
