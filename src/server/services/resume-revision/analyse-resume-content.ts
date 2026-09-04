import { MODEL_RESUME_ANALYSIS } from "@/lib/constants/models";
import { RESUME_ANALYSIS_TIMEOUT_MS } from "@/lib/constants/resume-revision";
import { LlmCallStage, ReasoningEffort } from "@/lib/enums/ai";
import { buildResumeAnalysisMessages } from "@/lib/helpers/resume-revision/build-resume-analysis-messages";
import { resolveAnalysisSuggestions } from "@/lib/helpers/resume-revision/resolve-analysis-suggestions";
import { resumeAnalysisSchema } from "@/lib/schemas";
import type { ResumeAnalysisExperienceInput } from "@/lib/types/resume-revision";
import type { ResumeRevisionAnalysis } from "@/lib/types/resume-revision";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import type {
  ResumeEducation,
  ResumeExperience,
  ResumeSkill,
} from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AnalyseResumeContentInput = {
  experiences: ResumeExperience[];
  skills: ResumeSkill[];
  education: ResumeEducation[];
  /** The resume's text layer, shown to the model as extra context when present. */
  extractedText: string | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Render a stored date as the "YYYY-MM-DD" the prompt reads, or null. */
function toDisplayDate(value: Date | null): string | null {
  return value === null ? null : value.toISOString().slice(0, 10);
}

/** Flatten a stored experience into the plain shape the prompt builder reads. */
function toExperienceInput(
  experience: ResumeExperience,
): ResumeAnalysisExperienceInput {
  return {
    companyName: experience.companyName,
    title: experience.title,
    startedOn: toDisplayDate(experience.startedOn),
    endedOn: toDisplayDate(experience.endedOn),
    isCurrent: experience.isCurrent,
    description: experience.description,
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Ask the model to critique a resume and ground its suggestions back to the
 * experience rows they cite. One completion, on a latency path the user watches.
 */
export async function analyseResumeContent(
  input: AnalyseResumeContentInput,
): Promise<ResumeRevisionAnalysis> {
  const completion = await createStructuredCompletion({
    model: MODEL_RESUME_ANALYSIS,
    schema: resumeAnalysisSchema,
    schemaName: "resume_analysis",
    stage: LlmCallStage.ResumeAnalysis,
    reasoningEffort: ReasoningEffort.Medium,
    timeoutMs: RESUME_ANALYSIS_TIMEOUT_MS,
    messages: buildResumeAnalysisMessages({
      experiences: input.experiences.map(toExperienceInput),
      skills: input.skills.map((skill) => skill.name),
      education: input.education.map((entry) => ({
        institution: entry.institution,
        credential: entry.credential,
        fieldOfStudy: entry.fieldOfStudy,
        startedOn: toDisplayDate(entry.startedOn),
        endedOn: toDisplayDate(entry.endedOn),
      })),
      extractedText: input.extractedText,
    }),
  });

  return resolveAnalysisSuggestions({
    analysis: completion.data,
    experienceIds: input.experiences.map((experience) => experience.id),
  });
}
