import { eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentRepository } from "@/server/db/schema";
import type { AssessmentRepository } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RenameAssessmentRepositoryInput = {
  githubRepoId: string;
  fullName: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Keyed on the stable numeric repository id, not the name, so a rename is
// tracked even though the name it renamed from is gone. Returns null when the
// repository is not one this platform provisioned.
/** Record a repository's new full name after a GitHub rename, if it is ours. */
export async function renameAssessmentRepository({
  githubRepoId,
  fullName,
  database = db,
}: RenameAssessmentRepositoryInput): Promise<AssessmentRepository | null> {
  const [row] = await database
    .update(assessmentRepository)
    .set({ fullName })
    .where(eq(assessmentRepository.githubRepoId, githubRepoId))
    .returning();

  return row ?? null;
}
