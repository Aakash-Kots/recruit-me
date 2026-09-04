import {
  ResumeRevisionSection,
  ResumeSuggestionField,
} from "@/lib/enums/resume-revision";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type { ResumeRevisionSuggestion } from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Drop a suggestion's replacement text into the draft field it anchors to. Only
 * experience title and description rewrites are dropped in; every other field is
 * a judgement the reader makes by hand, so the draft is returned untouched.
 */
export function applySuggestionToDraft(
  draft: ResumeRevisionDraft,
  suggestion: ResumeRevisionSuggestion,
): ResumeRevisionDraft {
  if (
    suggestion.suggestedText === null ||
    suggestion.section !== ResumeRevisionSection.Experience ||
    suggestion.resumeExperienceId === null
  ) {
    return draft;
  }

  const experiences = draft.experiences.map((experience) => {
    if (experience.sourceExperienceId !== suggestion.resumeExperienceId) {
      return experience;
    }
    if (suggestion.field === ResumeSuggestionField.Title) {
      return { ...experience, title: suggestion.suggestedText ?? experience.title };
    }
    if (suggestion.field === ResumeSuggestionField.Description) {
      return { ...experience, description: suggestion.suggestedText };
    }
    return experience;
  });

  return { ...draft, experiences };
}
