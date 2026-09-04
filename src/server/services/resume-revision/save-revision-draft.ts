import { and, eq } from "drizzle-orm";
import { ResumeRevisionStatus } from "@/lib/enums/resume-revision";
import { NotFoundError } from "@/lib/errors/common";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile, resumeRevision } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SaveRevisionDraftInput = {
  userId: string;
  revisionId: string;
  draft: ResumeRevisionDraft;
  /** The preview PDF's storage key, set when a preview render just uploaded it. */
  draftPdfKey?: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Persist the candidate's edits onto their live draft, so a preview or a page
 * refresh reads the same content they last saw. Scoped by user and to a draft.
 */
export async function saveRevisionDraft(
  input: SaveRevisionDraftInput,
): Promise<void> {
  const database = input.database ?? db;

  const [row] = await database
    .select({ id: resumeRevision.id })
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
    .set({
      draftPayload: input.draft,
      ...(input.draftPdfKey === undefined
        ? {}
        : { draftPdfKey: input.draftPdfKey }),
    })
    .where(eq(resumeRevision.id, row.id));
}
