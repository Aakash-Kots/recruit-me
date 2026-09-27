import { and, eq } from "drizzle-orm";
import { AssessmentFormat } from "@/lib/enums/assessments";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import type {
  AssessmentActivityContext,
  AssessmentPullRequestRef,
} from "@/lib/types/assessments";
import type { DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentPullRequest,
  assessmentRepository,
  githubAccount,
  githubAppInstallation,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindContextByRepositoryInput = {
  /** GitHub's numeric repository id, as text to match the stored join key. */
  githubRepoId: string;
  database: DbOrTransaction;
};

type FindContextByAssessmentInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

type FindAssessmentPullRequestIdInput = {
  assessmentRepositoryId: string;
  number: number;
  database: DbOrTransaction;
};

type ListAssessmentPullRequestRefsInput = {
  assessmentRepositoryId: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The repository row stores the installation's primary key rather than GitHub's
// numeric id, so a token cannot be minted without this join; the candidate login
// comes along because every commit is judged against it.
/** The columns every activity handler needs, given a repository row. */
function selectActivityContext(database: DbOrTransaction) {
  return database
    .select({
      assessmentId: assessment.id,
      assessmentRepositoryId: assessmentRepository.id,
      installationId: githubAppInstallation.installationId,
      fullName: assessmentRepository.fullName,
      defaultBranch: assessmentRepository.defaultBranch,
      candidateGithubLogin: githubAccount.login,
      baselineSha: assessmentRepository.baselineSha,
      captureSettingsSha: assessmentRepository.captureSettingsSha,
      format: assessment.format,
      dueAt: assessment.dueAt,
    })
    .from(assessmentRepository)
    .innerJoin(assessment, eq(assessment.id, assessmentRepository.assessmentId))
    .innerJoin(
      githubAppInstallation,
      eq(githubAppInstallation.id, assessmentRepository.installationId),
    )
    .innerJoin(
      githubAccount,
      eq(githubAccount.candidateProfileId, assessment.candidateProfileId),
    );
}

/** Split a stored `owner/name` into the two parts GitHub's API takes separately. */
function toActivityContext(row: {
  assessmentId: string;
  assessmentRepositoryId: string;
  installationId: string;
  fullName: string;
  defaultBranch: string;
  candidateGithubLogin: string;
  baselineSha: string | null;
  captureSettingsSha: string | null;
  format: string;
  dueAt: Date | null;
}): AssessmentActivityContext {
  const [ownerLogin = "", repositoryName = ""] = row.fullName.split("/");

  return {
    assessmentId: row.assessmentId,
    assessmentRepositoryId: row.assessmentRepositoryId,
    installationId: row.installationId,
    ownerLogin,
    repositoryName,
    defaultBranch: row.defaultBranch,
    candidateGithubLogin: row.candidateGithubLogin,
    baselineSha: row.baselineSha,
    captureSettingsSha: row.captureSettingsSha,
    // Carried as ISO because the context crosses Inngest steps as JSON.
    timedDueAt:
      toAssessmentFormat(row.format) === AssessmentFormat.Timed &&
      row.dueAt !== null
        ? row.dueAt.toISOString()
        : null,
  };
}

// Null rather than an error: GitHub sends deliveries for every repository the
// App is installed on, and one nobody here provisioned is a normal miss the
// caller marks ignored.
/** What a delivery handler needs, resolved from GitHub's repository id. */
export async function findAssessmentActivityContext({
  githubRepoId,
  database,
}: FindContextByRepositoryInput): Promise<AssessmentActivityContext | null> {
  const [row] = await selectActivityContext(database)
    .where(eq(assessmentRepository.githubRepoId, githubRepoId))
    .limit(1);

  return row ? toActivityContext(row) : null;
}

/** What a reconcile needs, resolved from the assessment it was asked about. */
export async function findAssessmentActivityContextByAssessment({
  assessmentId,
  database,
}: FindContextByAssessmentInput): Promise<AssessmentActivityContext | null> {
  const [row] = await selectActivityContext(database)
    .where(eq(assessmentRepository.assessmentId, assessmentId))
    .limit(1);

  return row ? toActivityContext(row) : null;
}

// Null when a review arrives ahead of the pull request it belongs to, which the
// reconcile backfills rather than the handler fabricating a stub row.
/** The stored row id of one pull request, or null when it is not stored yet. */
export async function findAssessmentPullRequestId({
  assessmentRepositoryId,
  number,
  database,
}: FindAssessmentPullRequestIdInput): Promise<string | null> {
  const [row] = await database
    .select({ id: assessmentPullRequest.id })
    .from(assessmentPullRequest)
    .where(
      and(
        eq(assessmentPullRequest.assessmentRepositoryId, assessmentRepositoryId),
        eq(assessmentPullRequest.number, number),
      ),
    )
    .limit(1);

  return row?.id ?? null;
}

// Serves both reconciles from one query: the commit walk needs the distinct head
// refs, and the pull request reconcile needs to know which rows still have no
// stats so it can spend a `pulls.get` on those alone.
/** Every stored pull request of a repository, with its ref and its stat totals. */
export async function listAssessmentPullRequestRefs({
  assessmentRepositoryId,
  database,
}: ListAssessmentPullRequestRefsInput): Promise<AssessmentPullRequestRef[]> {
  return database
    .select({
      number: assessmentPullRequest.number,
      headRef: assessmentPullRequest.headRef,
      changedFileCount: assessmentPullRequest.changedFileCount,
      commitCount: assessmentPullRequest.commitCount,
    })
    .from(assessmentPullRequest)
    .where(
      eq(assessmentPullRequest.assessmentRepositoryId, assessmentRepositoryId),
    );
}
