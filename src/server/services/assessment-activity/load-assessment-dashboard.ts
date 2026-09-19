import { eq } from "drizzle-orm";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import {
  AssessmentDisclosureVersion,
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { computeAssessmentMetrics } from "@/lib/helpers/assessments/compute-assessment-metrics";
import { resolveDisclosureVersion } from "@/lib/helpers/assessments/resolve-disclosure-version";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import {
  resolveLatestCheckRuns,
  resolvePullRequestCiVerdict,
} from "@/lib/helpers/assessments/resolve-latest-check-runs";
import { toStoredCheckRunConclusion, toStoredCheckRunStatus } from "@/lib/helpers/assessments/to-check-run-state";
import { toStoredPullRequestReviewState } from "@/lib/helpers/assessments/to-pull-request-review-state";
import { toStoredPullRequestState } from "@/lib/helpers/assessments/to-pull-request-state";
import type {
  AssessmentCheckRunCandidate,
  AssessmentDashboard,
  AssessmentMetrics,
  AssessmentPullRequestMetric,
} from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentCheckRun,
  assessmentCommit,
  assessmentPullRequest,
  assessmentPullRequestReview,
  githubAccount,
} from "@/server/db/schema";
import type { Assessment } from "@/server/db/types";
import {
  findAssessmentForCandidate,
  findAssessmentForOrganization,
  findAssessmentRepository,
} from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { loadWorkbenchDisclosure } from "@/server/services/workbench/load-workbench-disclosure";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadBusinessAssessmentDashboardInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

type LoadCandidateAssessmentDashboardInput = {
  userId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

type BuildAssessmentDashboardInput = {
  row: Assessment;
  audience: DashboardAudience;
  database: DbOrTransaction;
};

type ToAssessmentDashboardInput = {
  disclosureVersion: number | null;
  hasActivity: boolean;
  metrics: AssessmentMetrics;
  assessmentId: string;
  audience: DashboardAudience;
  status: AssessmentStatus;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The switch is the enforcement: adding a V3 to the enum makes this stop
// compiling until someone states what that version is allowed to carry. The
// workbench mirror is read only for V2, so a V1 dashboard costs no extra query.
/** Shape the computed metrics into the dashboard the accepted disclosure permits. */
async function toAssessmentDashboard({
  disclosureVersion,
  hasActivity,
  metrics,
  assessmentId,
  audience,
  status,
  database,
}: ToAssessmentDashboardInput): Promise<AssessmentDashboard> {
  const version = resolveDisclosureVersion(disclosureVersion);

  switch (version) {
    case AssessmentDisclosureVersion.V1:
      return { disclosureVersion: version, hasActivity, metrics };
    case AssessmentDisclosureVersion.V2:
    case AssessmentDisclosureVersion.V3:
      return {
        disclosureVersion: version,
        hasActivity,
        metrics,
        workbench: await loadWorkbenchDisclosure({
          assessmentId,
          audience,
          status,
          database,
        }),
      };
  }
}

// One builder for both callers, so the payload is identical by construction
// rather than by assertion: only the authorization above it differs. Commit rows
// never leave this function — they collapse into the metrics here.
/** Read an assessment's stored activity and reduce it to the disclosed numbers. */
async function buildAssessmentDashboard({
  row,
  audience,
  database,
}: BuildAssessmentDashboardInput): Promise<AssessmentDashboard> {
  const repository = await findAssessmentRepository({
    assessmentId: row.id,
    database,
  });

  // A never-provisioned assessment has nothing to read, and renders dashes
  // rather than an error: nothing has gone wrong, the work has not started.
  if (repository === null) {
    return toAssessmentDashboard({
      disclosureVersion: row.disclosureVersion,
      hasActivity: false,
      metrics: computeAssessmentMetrics({
        commits: [],
        pullRequests: [],
        reviews: [],
        acceptedAt: row.acceptedAt,
        submittedAt: row.submittedAt,
      }),
      assessmentId: row.id,
      audience,
      status: toAssessmentStatus(row.status),
      database,
    });
  }

  const [linkedAccount] = await database
    .select({ login: githubAccount.login })
    .from(githubAccount)
    .where(eq(githubAccount.candidateProfileId, row.candidateProfileId))
    .limit(1);
  const candidateLogin = (linkedAccount?.login ?? "").toLowerCase();

  const [commitRows, pullRequestRows, checkRunRows, reviewRows] =
    await Promise.all([
      database
        .select({
          additions: assessmentCommit.additions,
          deletions: assessmentCommit.deletions,
          isCandidateAuthored: assessmentCommit.isCandidateAuthored,
          isBaseline: assessmentCommit.isBaseline,
          isMergeCommit: assessmentCommit.isMergeCommit,
        })
        .from(assessmentCommit)
        .where(eq(assessmentCommit.assessmentRepositoryId, repository.id)),
      database
        .select({
          state: assessmentPullRequest.state,
          isDraft: assessmentPullRequest.isDraft,
          additions: assessmentPullRequest.additions,
          deletions: assessmentPullRequest.deletions,
          changedFileCount: assessmentPullRequest.changedFileCount,
          commitCount: assessmentPullRequest.commitCount,
          openedAt: assessmentPullRequest.openedAt,
          headSha: assessmentPullRequest.headSha,
        })
        .from(assessmentPullRequest)
        .where(eq(assessmentPullRequest.assessmentRepositoryId, repository.id)),
      database
        .select({
          githubCheckRunId: assessmentCheckRun.githubCheckRunId,
          headSha: assessmentCheckRun.headSha,
          name: assessmentCheckRun.name,
          status: assessmentCheckRun.status,
          conclusion: assessmentCheckRun.conclusion,
          htmlUrl: assessmentCheckRun.htmlUrl,
        })
        .from(assessmentCheckRun)
        .where(eq(assessmentCheckRun.assessmentRepositoryId, repository.id)),
      // Joined rather than filtered by pull request id, so the reviews arrive in
      // the same round trip as everything else.
      database
        .select({
          state: assessmentPullRequestReview.state,
          reviewerLogin: assessmentPullRequestReview.reviewerLogin,
        })
        .from(assessmentPullRequestReview)
        .innerJoin(
          assessmentPullRequest,
          eq(assessmentPullRequest.id, assessmentPullRequestReview.pullRequestId),
        )
        .where(eq(assessmentPullRequest.assessmentRepositoryId, repository.id)),
    ]);

  const checkRunCandidates: AssessmentCheckRunCandidate[] = checkRunRows.map(
    (run) => ({
      githubCheckRunId: run.githubCheckRunId,
      headSha: run.headSha,
      name: run.name,
      status: toStoredCheckRunStatus(run.status),
      conclusion: toStoredCheckRunConclusion(run.conclusion),
      htmlUrl: run.htmlUrl,
    }),
  );

  const pullRequests: AssessmentPullRequestMetric[] = pullRequestRows.map(
    (pullRequest) => ({
      state: toStoredPullRequestState(pullRequest.state),
      isDraft: pullRequest.isDraft,
      additions: pullRequest.additions,
      deletions: pullRequest.deletions,
      changedFileCount: pullRequest.changedFileCount,
      commitCount: pullRequest.commitCount,
      openedAt: pullRequest.openedAt,
      ciVerdict: resolvePullRequestCiVerdict(
        resolveLatestCheckRuns({
          runs: checkRunCandidates,
          headSha: pullRequest.headSha,
        }),
      ),
    }),
  );

  return toAssessmentDashboard({
    disclosureVersion: row.disclosureVersion,
    hasActivity: true,
    metrics: computeAssessmentMetrics({
      commits: commitRows,
      pullRequests,
      reviews: reviewRows.map((review) => ({
        state: toStoredPullRequestReviewState(review.state),
        isCandidateAuthored:
          review.reviewerLogin.toLowerCase() === candidateLogin,
      })),
      acceptedAt: row.acceptedAt,
      submittedAt: row.submittedAt,
    }),
    assessmentId: row.id,
    audience,
    status: toAssessmentStatus(row.status),
    database,
  });
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** The activity dashboard as the workspace sees it. */
export async function loadBusinessAssessmentDashboard({
  organizationId,
  actorUserId,
  assessmentId,
  database = dbRead,
}: LoadBusinessAssessmentDashboardInput): Promise<AssessmentDashboard> {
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

  return buildAssessmentDashboard({
    row,
    audience: DashboardAudience.Business,
    database,
  });
}

// The same builder and the same return type as the business loader: what the
// candidate was promised they could see is what the compiler enforces they do.
/** The activity dashboard as the candidate sees it, mirroring the workspace's. */
export async function loadCandidateAssessmentDashboard({
  userId,
  assessmentId,
  database = dbRead,
}: LoadCandidateAssessmentDashboardInput): Promise<AssessmentDashboard> {
  const row = await findAssessmentForCandidate({
    userId,
    assessmentId,
    database,
  });
  if (!row) throw new AssessmentNotFoundError();

  return buildAssessmentDashboard({
    row,
    audience: DashboardAudience.Candidate,
    database,
  });
}
