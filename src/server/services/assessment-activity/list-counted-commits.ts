import { asc, eq } from "drizzle-orm";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { isCountedCandidateCommit } from "@/lib/helpers/assessments/commit-filters";
import { toFirstLineSnippet } from "@/lib/helpers/workbench/clip-activity-snippet";
import type { RecordingCommitView } from "@/lib/types/assessment-recordings";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentCommit } from "@/server/db/schema";
import {
  findAssessmentForOrganization,
  findAssessmentRepository,
} from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListCountedCommitsInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Business-only, and filtered by the same rule the metrics count by, so a
// template or merge commit never reads as something the candidate did on screen.
/** An assessment's counted candidate commits, oldest first, as the recording timeline marks them. */
export async function listCountedCommits({
  organizationId,
  actorUserId,
  assessmentId,
  database = dbRead,
}: ListCountedCommitsInput): Promise<RecordingCommitView[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const row = await findAssessmentForOrganization({
    organizationId,
    assessmentId,
    database,
  });
  if (!row) throw new AssessmentNotFoundError();

  const repository = await findAssessmentRepository({ assessmentId, database });
  if (repository === null) return [];

  const rows = await database
    .select({
      sha: assessmentCommit.sha,
      message: assessmentCommit.message,
      committedAt: assessmentCommit.committedAt,
      isCandidateAuthored: assessmentCommit.isCandidateAuthored,
      isBaseline: assessmentCommit.isBaseline,
      isMergeCommit: assessmentCommit.isMergeCommit,
    })
    .from(assessmentCommit)
    .where(eq(assessmentCommit.assessmentRepositoryId, repository.id))
    .orderBy(asc(assessmentCommit.committedAt));

  return rows.filter(isCountedCandidateCommit).map((commit) => ({
    sha: commit.sha,
    summary: toFirstLineSnippet(commit.message),
    committedAt: commit.committedAt,
  }));
}
