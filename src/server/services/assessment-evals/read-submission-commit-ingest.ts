import { and, eq, inArray } from "drizzle-orm";
import { isCountedCandidateCommit } from "@/lib/helpers/assessments/commit-filters";
import type { SubmissionCommitIngest } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentCommit, assessmentRepository } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadSubmissionCommitIngestInput = {
  assessmentId: string;
  shas: string[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Reconcile is sent alongside the evals at submit, so the submission's commits
// may still be arriving; the pipeline polls this until nothing is missing.
/** How many of a submission's commits are not stored yet, and how many stored ones are the candidate's. */
export async function readSubmissionCommitIngest({
  assessmentId,
  shas,
  database = db,
}: ReadSubmissionCommitIngestInput): Promise<SubmissionCommitIngest> {
  if (shas.length === 0) {
    return { missingShaCount: 0, countedCandidateCommitCount: 0 };
  }

  const rows = await database
    .select({
      isCandidateAuthored: assessmentCommit.isCandidateAuthored,
      isBaseline: assessmentCommit.isBaseline,
      isMergeCommit: assessmentCommit.isMergeCommit,
    })
    .from(assessmentCommit)
    .innerJoin(
      assessmentRepository,
      eq(assessmentRepository.id, assessmentCommit.assessmentRepositoryId),
    )
    .where(
      and(
        eq(assessmentRepository.assessmentId, assessmentId),
        inArray(assessmentCommit.sha, shas),
      ),
    );

  return {
    missingShaCount: shas.length - rows.length,
    countedCandidateCommitCount: rows.filter(isCountedCandidateCommit).length,
  };
}
