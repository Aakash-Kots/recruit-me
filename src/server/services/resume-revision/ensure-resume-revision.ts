import { and, eq } from "drizzle-orm";
import { NotFoundError } from "@/lib/errors/common";
import { ResumeRevisionStatus } from "@/lib/enums/resume-revision";
import type { ResumeRevisionSummary } from "@/lib/types/resume-revision";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resumeRevision } from "@/server/db/schema";
import { toResumeRevisionSummary } from "@/server/services/resume-revision/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EnsureResumeRevisionInput = {
  candidateProfileId: string;
  activeResumeId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Return the candidate's live revision draft, creating one if none exists. A
 * draft left pointing at a superseded resume is reset to the current one and its
 * stale analysis and edits cleared, since they describe a resume no longer live.
 */
export async function ensureResumeRevision(
  input: EnsureResumeRevisionInput,
): Promise<ResumeRevisionSummary> {
  const database = input.database ?? db;

  return database.transaction(async (transaction) => {
    const [existing] = await transaction
      .select()
      .from(resumeRevision)
      .where(
        and(
          eq(resumeRevision.candidateProfileId, input.candidateProfileId),
          eq(resumeRevision.status, ResumeRevisionStatus.Draft),
        ),
      )
      .limit(1);

    if (existing && existing.sourceResumeId === input.activeResumeId) {
      return toResumeRevisionSummary(existing);
    }

    if (existing) {
      const [reset] = await transaction
        .update(resumeRevision)
        .set({
          sourceResumeId: input.activeResumeId,
          analysis: null,
          analyzedAt: null,
          draftPayload: null,
          draftPdfKey: null,
        })
        .where(eq(resumeRevision.id, existing.id))
        .returning();
      if (!reset) throw new NotFoundError(`No revision ${existing.id}`);
      return toResumeRevisionSummary(reset);
    }

    const [created] = await transaction
      .insert(resumeRevision)
      .values({
        candidateProfileId: input.candidateProfileId,
        sourceResumeId: input.activeResumeId,
      })
      .returning();
    if (!created) {
      throw new NotFoundError("Could not create a resume revision");
    }
    return toResumeRevisionSummary(created);
  });
}
