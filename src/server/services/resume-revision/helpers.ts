import { ResumeRevisionStatus } from "@/lib/enums/resume-revision";
import { storedResumeSuggestionSchema } from "@/lib/schemas";
import type {
  ResumeRevisionAnalysis,
  ResumeRevisionSummary,
} from "@/lib/types/resume-revision";
import type { ResumeRevision } from "@/server/db/types";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/**
 * Revalidate a stored analysis, keeping only suggestions that still parse. The
 * column is jsonb behind a cast, so a draft written against an older shape would
 * otherwise rehydrate with fields TypeScript insists are there.
 */
function toStoredAnalysis(
  value: ResumeRevision["analysis"],
): ResumeRevisionAnalysis | null {
  if (value === null) return null;

  const suggestions = value.suggestions.flatMap((suggestion) => {
    const parsed = storedResumeSuggestionSchema.safeParse(suggestion);
    return parsed.success ? [parsed.data] : [];
  });
  return { overallAssessment: value.overallAssessment ?? "", suggestions };
}

/** Narrow a stored revision row into the summary the revise flow renders from. */
export function toResumeRevisionSummary(
  row: ResumeRevision,
): ResumeRevisionSummary {
  return {
    id: row.id,
    sourceResumeId: row.sourceResumeId,
    // Narrowed by lookup rather than cast, so a pgEnum that gains a value
    // surfaces as a miss instead of a string masquerading as the TS enum.
    status:
      Object.values(ResumeRevisionStatus).find(
        (status) => status === row.status,
      ) ?? ResumeRevisionStatus.Draft,
    analysis: toStoredAnalysis(row.analysis),
    analyzedAt: row.analyzedAt,
    draftPayload: row.draftPayload,
    draftPdfKey: row.draftPdfKey,
  };
}
