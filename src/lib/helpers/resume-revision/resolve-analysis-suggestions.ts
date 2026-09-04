import { ResumeRevisionSection } from "@/lib/enums/resume-revision";
import type { ResumeAnalysis } from "@/lib/schemas";
import type { ResumeRevisionAnalysis } from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveAnalysisSuggestionsInput = {
  analysis: ResumeAnalysis;
  /** Experience row ids in the order they were numbered in the prompt. */
  experienceIds: string[];
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Ground each suggestion's 1-based experienceNumber to a real row id. An
 * experience-section suggestion citing a number outside the range is dropped:
 * without a row to anchor to, the edit form could never show or apply it.
 */
export function resolveAnalysisSuggestions(
  input: ResolveAnalysisSuggestionsInput,
): ResumeRevisionAnalysis {
  const suggestions = input.analysis.suggestions.flatMap((suggestion, index) => {
    const isExperience =
      suggestion.section === ResumeRevisionSection.Experience;
    const experienceId =
      suggestion.experienceNumber === null
        ? null
        : (input.experienceIds[suggestion.experienceNumber - 1] ?? null);

    if (isExperience && experienceId === null) return [];

    return [
      {
        id: `suggestion-${index}`,
        section: suggestion.section,
        resumeExperienceId: isExperience ? experienceId : null,
        field: suggestion.field,
        severity: suggestion.severity,
        issue: suggestion.issue,
        recommendation: suggestion.recommendation,
        suggestedText: suggestion.suggestedText,
        sourceQuote: suggestion.sourceQuote,
      },
    ];
  });

  return {
    overallAssessment: input.analysis.overallAssessment,
    suggestions,
  };
}
