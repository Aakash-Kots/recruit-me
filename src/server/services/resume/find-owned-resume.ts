import { and, eq } from "drizzle-orm";
import { NotFoundError } from "@/lib/errors/common";
import type { OwnedResume } from "@/lib/types/resume";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile, resume } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindOwnedResumeInput = {
  resumeId: string;
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The single ownership gate: storage runs under the service-role key, so this
// join is all that stands between a guessed id and someone else's resume.
/** Read a resume only if it belongs to this user, throwing if it does not. */
export async function findOwnedResume(
  input: FindOwnedResumeInput,
): Promise<OwnedResume> {
  const database = input.database ?? db;

  const [owned] = await database
    .select({
      id: resume.id,
      candidateProfileId: resume.candidateProfileId,
      storageKey: resume.storageKey,
      contentType: resume.contentType,
      byteSize: resume.byteSize,
    })
    .from(resume)
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, resume.candidateProfileId),
    )
    .where(
      and(eq(resume.id, input.resumeId), eq(candidateProfile.userId, input.userId)),
    )
    .limit(1);

  // Not-found rather than forbidden: distinguishing the two would confirm which
  // resume ids exist.
  if (!owned) throw new NotFoundError("Resume not found");
  return owned;
}
