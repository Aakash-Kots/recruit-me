import { and, eq } from "drizzle-orm";
import { ResumeRevisionStatus } from "@/lib/enums/resume-revision";
import type { ResumeRevisionSummary } from "@/lib/types/resume-revision";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile, resumeRevision } from "@/server/db/schema";
import { toResumeRevisionSummary } from "@/server/services/resume-revision/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindResumeRevisionInput = {
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Read the candidate's live revision draft, so the page can rehydrate it. */
export async function findResumeRevision(
  input: FindResumeRevisionInput,
): Promise<ResumeRevisionSummary | null> {
  const database = input.database ?? db;

  const [draft] = await database
    .select()
    .from(resumeRevision)
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, resumeRevision.candidateProfileId),
    )
    .where(
      and(
        eq(candidateProfile.userId, input.userId),
        eq(resumeRevision.status, ResumeRevisionStatus.Draft),
      ),
    )
    .limit(1);

  return draft ? toResumeRevisionSummary(draft.resume_revision) : null;
}
