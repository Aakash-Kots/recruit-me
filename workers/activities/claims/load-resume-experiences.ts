import { findResumeExperiences } from "@/server/services/resume/find-resume-experiences";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadResumeExperiencesActivityInput = {
  resumeId: string;
};

// The rows themselves are deliberately absent: their dates would arrive back as
// strings on replay, and Drizzle would then fail writing them to a timestamp.
type LoadResumeExperiencesActivityResult = {
  experienceIds: string[];
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** List the experiences claim extraction will run over, in display order. */
export async function executeLoadResumeExperiencesActivity(
  input: LoadResumeExperiencesActivityInput,
): Promise<LoadResumeExperiencesActivityResult> {
  try {
    const experiences = await findResumeExperiences({
      resumeId: input.resumeId,
    });
    return { experienceIds: experiences.map((experience) => experience.id) };
  } catch (error) {
    throw toInngestError(error);
  }
}
