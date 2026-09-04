import { MODEL_RESUME_ANALYSIS } from "@/lib/constants/models";
import { RESUME_ANALYSIS_TIMEOUT_MS } from "@/lib/constants/resume-revision";
import { LlmCallStage, ReasoningEffort } from "@/lib/enums/ai";
import { buildResumeAnalysisMessages } from "@/lib/helpers/resume-revision/build-resume-analysis-messages";
import { resolveAnalysisSuggestions } from "@/lib/helpers/resume-revision/resolve-analysis-suggestions";
import { seedRevisionDraft } from "@/lib/helpers/resume-revision/seed-revision-draft";
import { toResumeDocumentBlocks } from "@/lib/helpers/resume-revision/to-resume-document-blocks";
import { resumeAnalysisSchema } from "@/lib/schemas";
import type {
  ResumeRevisionAnalysis,
  ResumeRevisionHeader,
} from "@/lib/types/resume-revision";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import type {
  ResumeCertification,
  ResumeEducation,
  ResumeExperience,
  ResumeLink,
  ResumeProject,
  ResumeSkill,
} from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AnalyseResumeContentInput = {
  /** The resume's own opening paragraph, which is a block the model can cite. */
  summary: string | null;
  experiences: ResumeExperience[];
  skills: ResumeSkill[];
  education: ResumeEducation[];
  projects: ResumeProject[];
  certifications: ResumeCertification[];
  links: ResumeLink[];
  header: ResumeRevisionHeader;
  /** The resume's text layer, shown to the model as extra context when present. */
  extractedText: string | null;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Ask the model to critique a resume, showing it the same blocks the candidate's
 * document renders so every suggestion comes back with a position we can draw.
 */
export async function analyseResumeContent(
  input: AnalyseResumeContentInput,
): Promise<ResumeRevisionAnalysis> {
  const draft = seedRevisionDraft({
    summary: input.summary,
    experiences: input.experiences,
    skills: input.skills,
    education: input.education,
    projects: input.projects,
    certifications: input.certifications,
    links: input.links,
  });
  const blocks = toResumeDocumentBlocks({ draft, header: input.header });

  const completion = await createStructuredCompletion({
    model: MODEL_RESUME_ANALYSIS,
    schema: resumeAnalysisSchema,
    schemaName: "resume_analysis",
    stage: LlmCallStage.ResumeAnalysis,
    reasoningEffort: ReasoningEffort.Medium,
    timeoutMs: RESUME_ANALYSIS_TIMEOUT_MS,
    messages: buildResumeAnalysisMessages({
      blocks,
      extractedText: input.extractedText,
    }),
  });

  return resolveAnalysisSuggestions({
    analysis: completion.data,
    experienceIds: input.experiences.map((experience) => experience.id),
    entryCounts: {
      education: input.education.length,
      projects: input.projects.length,
      certifications: input.certifications.length,
      links: input.links.length,
    },
  });
}
