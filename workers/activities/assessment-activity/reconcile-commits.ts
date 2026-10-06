import { GITHUB_BRANCH_REF_PREFIX } from "@/lib/constants/github-app";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { AssessmentActivitySignalSource } from "@/lib/enums/assessment-activity";
import { db } from "@/server/db/client";
import { publishAssessmentActivitySignal } from "@/server/assessment-activity-bus";
import {
  findAssessmentActivityContextByAssessment,
  listAssessmentPullRequestRefs,
} from "@/server/services/assessment-activity/helpers";
import { ingestAssessmentCommits } from "./ingest-assessment-commits";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReconcileCommitsActivityInput = {
  assessmentId: string;
};

type ReconcileCommitsActivityResult = {
  commitCount: number;
  refCount: number;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The default branch alone is not enough: a candidate who works on a branch and
// opens a pull request without merging has no commits on it, which would render
// zero commits beside one pull request.
/** Walk the default branch and every stored pull request head, storing commits. */
export async function executeReconcileCommitsActivity({
  assessmentId,
}: ReconcileCommitsActivityInput): Promise<ReconcileCommitsActivityResult> {
  try {
    const context = await findAssessmentActivityContextByAssessment({
      assessmentId,
      database: db,
    });
    if (context === null) throw new AssessmentNotFoundError();

    const stored = await listAssessmentPullRequestRefs({
      assessmentRepositoryId: context.assessmentRepositoryId,
      database: db,
    });
    const refs = [
      ...new Set([
        context.defaultBranch,
        ...stored.map((pullRequest) => pullRequest.headRef),
      ]),
    ];

    let commitCount = 0;
    for (const ref of refs) {
      commitCount += await ingestAssessmentCommits({
        context,
        qualifiedRef: `${GITHUB_BRANCH_REF_PREFIX}${ref}`,
        receivedAt: null,
      });
    }

    await publishAssessmentActivitySignal({
      assessmentId: context.assessmentId,
      source: AssessmentActivitySignalSource.Github,
    });
    return { commitCount, refCount: refs.length };
  } catch (error) {
    throw toInngestError(error);
  }
}
