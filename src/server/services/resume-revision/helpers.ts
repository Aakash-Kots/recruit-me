import { ResumeRevisionStatus } from "@/lib/enums/resume-revision";
import type { ResumeRevisionSummary } from "@/lib/types/resume-revision";
import type { ResumeRevision } from "@/server/db/types";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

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
    analysis: row.analysis,
    analyzedAt: row.analyzedAt,
    draftPayload: row.draftPayload,
  };
}
