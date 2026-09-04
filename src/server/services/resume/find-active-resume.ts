import { and, eq } from "drizzle-orm";
import type { ActiveResume } from "@/lib/types/resume";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile, resume } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindActiveResumeInput = {
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The active resume, not the newest: the revise flow operates on the resume the
// candidate currently presents, which a mid-parse upload has not yet become.
/** Read the candidate's live resume and the text an analysis reads from. */
export async function findActiveResume(
  input: FindActiveResumeInput,
): Promise<ActiveResume | null> {
  const database = input.database ?? db;

  const [active] = await database
    .select({
      id: resume.id,
      candidateProfileId: resume.candidateProfileId,
      storageKey: resume.storageKey,
      contentType: resume.contentType,
      originalFilename: resume.originalFilename,
      extractedText: resume.extractedText,
      summaryText: resume.summaryText,
      extractionDiagnostics: resume.extractionDiagnostics,
    })
    .from(resume)
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, resume.candidateProfileId),
    )
    .where(
      and(eq(candidateProfile.userId, input.userId), eq(resume.isActive, true)),
    )
    .limit(1);

  if (active === undefined) return null;

  const { extractionDiagnostics, ...columns } = active;
  return { ...columns, pageCount: extractionDiagnostics?.pageCount ?? null };
}
