import { eq } from "drizzle-orm";
import { AssessmentRepositoryStatus } from "@/lib/enums/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentRepository } from "@/server/db/schema";
import type { AssessmentRepository } from "@/server/db/types";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Which column locates the repository row to move. */
export enum RepositoryKey {
  GithubRepoId = "github_repo_id",
  AssessmentId = "assessment_id",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The webhook path knows only GitHub's repository id; the freeze path knows the
// assessment. A discriminated key keeps both callers on one service.
type MarkAssessmentRepositoryStatusInput = {
  status: AssessmentRepositoryStatus;
  database?: DbOrTransaction;
} & (
  | { by: RepositoryKey.GithubRepoId; githubRepoId: string }
  | { by: RepositoryKey.AssessmentId; assessmentId: string }
);

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Returns null rather than throwing when nothing matches: a `member` delivery for
// a repository the platform did not provision is a normal miss, not an error.
/** Move the provisioned repository row to a new status, if it exists. */
export async function markAssessmentRepositoryStatus(
  input: MarkAssessmentRepositoryStatusInput,
): Promise<AssessmentRepository | null> {
  const database = input.database ?? db;
  const where =
    input.by === RepositoryKey.GithubRepoId
      ? eq(assessmentRepository.githubRepoId, input.githubRepoId)
      : eq(assessmentRepository.assessmentId, input.assessmentId);

  const [row] = await database
    .update(assessmentRepository)
    .set({ status: input.status })
    .where(where)
    .returning();

  return row ?? null;
}
