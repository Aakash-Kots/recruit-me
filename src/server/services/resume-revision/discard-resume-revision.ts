import { and, eq } from "drizzle-orm";
import { ResumeRevisionStatus } from "@/lib/enums/resume-revision";
import { NotFoundError } from "@/lib/errors/common";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile, resumeRevision } from "@/server/db/schema";
import { removeObject } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DiscardResumeRevisionInput = {
  userId: string;
  revisionId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Retire the candidate's live draft and delete its preview PDF, freeing the
 * single-draft slot for the next revision. Scoped by user so one candidate
 * cannot discard another's draft.
 */
export async function discardResumeRevision(
  input: DiscardResumeRevisionInput,
): Promise<void> {
  const database = input.database ?? db;

  const [row] = await database
    .select({
      id: resumeRevision.id,
      draftPdfKey: resumeRevision.draftPdfKey,
    })
    .from(resumeRevision)
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, resumeRevision.candidateProfileId),
    )
    .where(
      and(
        eq(resumeRevision.id, input.revisionId),
        eq(candidateProfile.userId, input.userId),
        eq(resumeRevision.status, ResumeRevisionStatus.Draft),
      ),
    )
    .limit(1);
  if (!row) throw new NotFoundError(`No draft revision ${input.revisionId}`);

  await database
    .update(resumeRevision)
    .set({ status: ResumeRevisionStatus.Discarded })
    .where(eq(resumeRevision.id, row.id));

  // After the status flip, so a failed delete leaves an orphaned object rather
  // than a draft that reads live but whose preview bytes are already gone.
  if (row.draftPdfKey) await removeObject(row.draftPdfKey);
}
