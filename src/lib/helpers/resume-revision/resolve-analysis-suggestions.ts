import {
  RESUME_BLOCK_SECTIONS,
  RESUME_INDEXED_BLOCK_KINDS,
} from "@/lib/constants/resume-revision";
import {
  ResumeBlockKind,
  ResumeRevisionSection,
} from "@/lib/enums/resume-revision";
import type { ResumeAnalysis } from "@/lib/schemas";
import type {
  ResumeBlockAnchor,
  ResumeRevisionAnalysis,
  ResumeRevisionSuggestion,
  ResumeSectionEntryCounts,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveAnalysisSuggestionsInput = {
  analysis: ResumeAnalysis;
  /** Experience row ids in the order their blocks were numbered in the prompt. */
  experienceIds: string[];
  entryCounts: ResumeSectionEntryCounts;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EXPERIENCE_BLOCK_KINDS: readonly ResumeBlockKind[] = [
  ResumeBlockKind.ExperienceRole,
  ResumeBlockKind.ExperienceCompany,
  ResumeBlockKind.ExperienceDates,
  ResumeBlockKind.ExperienceDescription,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Read the 1-based entry number the model cited as a 0-based array index. */
function toEntryIndex(kind: ResumeBlockKind, entryNumber: number | null): number {
  if (!RESUME_INDEXED_BLOCK_KINDS.includes(kind)) return 0;
  return (entryNumber ?? 1) - 1;
}

// Experience is absent: its bound is the id list, which the caller checks so the
// row id travels with the suggestion rather than only its position.
/** How many entries the cited kind's section has, or null when it is unbounded. */
function readEntryLimit(
  kind: ResumeBlockKind,
  counts: ResumeSectionEntryCounts,
): number | null {
  switch (RESUME_BLOCK_SECTIONS[kind]) {
    case ResumeRevisionSection.Education:
      return counts.education;
    case ResumeRevisionSection.Projects:
      return counts.projects;
    case ResumeRevisionSection.Certifications:
      return counts.certifications;
    case ResumeRevisionSection.Links:
      return counts.links;
    default:
      return null;
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Turn each suggestion's stated block address into an anchor the document can
 * place, and an experience row id where one exists. A suggestion citing an entry
 * that is not there is dropped: with nowhere to point, it could never be shown.
 */
export function resolveAnalysisSuggestions(
  input: ResolveAnalysisSuggestionsInput,
): ResumeRevisionAnalysis {
  const suggestions = input.analysis.suggestions.flatMap(
    (suggestion, index): ResumeRevisionSuggestion[] => {
      const base = {
        id: `suggestion-${index}`,
        severity: suggestion.severity,
        issue: suggestion.issue,
        recommendation: suggestion.recommendation,
        suggestedText: suggestion.suggestedText,
        sourceQuote: suggestion.sourceQuote,
      };

      if (suggestion.blockKind === null) {
        return [{ ...base, anchor: null, resumeExperienceId: null }];
      }

      const entryIndex = toEntryIndex(suggestion.blockKind, suggestion.entryNumber);
      if (entryIndex < 0) return [];

      const anchor: ResumeBlockAnchor = {
        kind: suggestion.blockKind,
        entryIndex,
      };

      if (EXPERIENCE_BLOCK_KINDS.includes(suggestion.blockKind)) {
        const resumeExperienceId = input.experienceIds[entryIndex];
        if (resumeExperienceId === undefined) return [];
        return [{ ...base, anchor, resumeExperienceId }];
      }

      const entryLimit = readEntryLimit(suggestion.blockKind, input.entryCounts);
      if (entryLimit !== null && entryIndex >= entryLimit) return [];

      return [{ ...base, anchor, resumeExperienceId: null }];
    },
  );

  return {
    overallAssessment: input.analysis.overallAssessment,
    suggestions,
  };
}
