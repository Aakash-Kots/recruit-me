import { and, eq, inArray } from "drizzle-orm";
import { isAssessmentOverdue } from "@/lib/helpers/assessments/is-assessment-overdue";
import { toCandidateDisplayName } from "@/lib/helpers/candidate-profile/to-candidate-display-name";
import {
  toAssessmentRepositoryStatus,
  toAssessmentStatus,
} from "@/lib/helpers/assessments/to-assessment-status";
import type {
  AssessmentMilestones,
  AssessmentRepositoryView,
  AssessmentSummary,
} from "@/lib/types/assessments";
import type { DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentBrief,
  assessmentRepository,
  candidateProfile,
  githubAppInstallation,
} from "@/server/db/schema";
import type { Assessment, AssessmentRepository } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindAssessmentForOrganizationInput = {
  organizationId: string;
  assessmentId: string;
  database: DbOrTransaction;
};

type FindAssessmentForCandidateInput = {
  userId: string;
  assessmentId: string;
  database: DbOrTransaction;
};

type FindAssessmentRepositoryInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

type ReadAssessmentSummariesInput = {
  rows: Assessment[];
  database: DbOrTransaction;
};

type AssessmentGithubContext = {
  repository: AssessmentRepository;
  /** GitHub's own numeric installation id, the one that mints a token. */
  installationId: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Scoped by organization rather than by id alone, so an assessment id guessed
// from another workspace reads as missing rather than as forbidden.
/** One assessment of a workspace, or null when the workspace has no such row. */
export async function findAssessmentForOrganization({
  organizationId,
  assessmentId,
  database,
}: FindAssessmentForOrganizationInput): Promise<Assessment | null> {
  const [row] = await database
    .select()
    .from(assessment)
    .where(
      and(
        eq(assessment.id, assessmentId),
        eq(assessment.organizationId, organizationId),
      ),
    )
    .limit(1);

  return row ?? null;
}

/** One assessment of a workspace, locked until the transaction ends. */
export async function lockAssessmentForOrganization({
  organizationId,
  assessmentId,
  database,
}: FindAssessmentForOrganizationInput): Promise<Assessment | null> {
  const [row] = await database
    .select()
    .from(assessment)
    .where(
      and(
        eq(assessment.id, assessmentId),
        eq(assessment.organizationId, organizationId),
      ),
    )
    .limit(1)
    .for("update");

  return row ?? null;
}

// The join through candidateProfile.userId is the authorization: a candidate can
// only reach an assessment that hangs off their own profile.
/** One assessment of a candidate, or null when they have no such row. */
export async function findAssessmentForCandidate({
  userId,
  assessmentId,
  database,
}: FindAssessmentForCandidateInput): Promise<Assessment | null> {
  const [row] = await database
    .select({ assessment })
    .from(assessment)
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, assessment.candidateProfileId),
    )
    .where(
      and(eq(assessment.id, assessmentId), eq(candidateProfile.userId, userId)),
    )
    .limit(1);

  return row?.assessment ?? null;
}

/** One assessment of a candidate, locked until the transaction ends. */
export async function lockAssessmentForCandidate({
  userId,
  assessmentId,
  database,
}: FindAssessmentForCandidateInput): Promise<Assessment | null> {
  const [row] = await database
    .select({ assessment })
    .from(assessment)
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, assessment.candidateProfileId),
    )
    .where(
      and(eq(assessment.id, assessmentId), eq(candidateProfile.userId, userId)),
    )
    .limit(1)
    .for("update", { of: assessment });

  return row?.assessment ?? null;
}

/** The repository provisioned for an assessment, or null before provisioning. */
export async function findAssessmentRepository({
  assessmentId,
  database,
}: FindAssessmentRepositoryInput): Promise<AssessmentRepository | null> {
  const [row] = await database
    .select()
    .from(assessmentRepository)
    .where(eq(assessmentRepository.assessmentId, assessmentId))
    .limit(1);

  return row ?? null;
}

// The row stores the installation's primary key, not GitHub's numeric id, so a
// token cannot be minted without this join. Returns null when the repository is
// not yet provisioned.
/** The provisioned repository plus the numeric installation id that mints its token. */
export async function findAssessmentGithubContext({
  assessmentId,
  database,
}: FindAssessmentRepositoryInput): Promise<AssessmentGithubContext | null> {
  const [row] = await database
    .select({
      repository: assessmentRepository,
      installationId: githubAppInstallation.installationId,
    })
    .from(assessmentRepository)
    .innerJoin(
      githubAppInstallation,
      eq(githubAppInstallation.id, assessmentRepository.installationId),
    )
    .where(eq(assessmentRepository.assessmentId, assessmentId))
    .limit(1);

  return row ?? null;
}

/** Pull the six milestone timestamps off an assessment row. */
export function toAssessmentMilestones(row: Assessment): AssessmentMilestones {
  return {
    invitedAt: row.invitedAt,
    acceptedAt: row.acceptedAt,
    startedAt: row.startedAt,
    submittedAt: row.submittedAt,
    completedAt: row.completedAt,
    closedAt: row.closedAt,
  };
}

/** Flatten a repository row into the shape both dashboards render. */
export function toAssessmentRepositoryView(
  row: AssessmentRepository,
): AssessmentRepositoryView {
  return {
    fullName: row.fullName,
    htmlUrl: row.htmlUrl,
    defaultBranch: row.defaultBranch,
    status: toAssessmentRepositoryStatus(row.status),
  };
}

// One extra query each for brief titles and candidate names rather than a wide
// join per row, so the list page and the issue action share one shape without
// repeating the join. Overdue is computed against the caller's clock at read.
/** Turn assessment rows into the summaries the business list renders. */
export async function readAssessmentSummaries({
  rows,
  database,
}: ReadAssessmentSummariesInput): Promise<AssessmentSummary[]> {
  if (rows.length === 0) return [];
  const now = new Date();

  const briefIds = [...new Set(rows.map((row) => row.briefId))];
  const candidateProfileIds = [
    ...new Set(rows.map((row) => row.candidateProfileId)),
  ];

  const briefRows = await database
    .select({ id: assessmentBrief.id, title: assessmentBrief.title })
    .from(assessmentBrief)
    .where(inArray(assessmentBrief.id, briefIds));
  const briefTitleById = new Map(
    briefRows.map((row) => [row.id, row.title] as const),
  );

  // Read from the profile rather than joined from `user`: an imported profile
  // has no user row, and an inner join drops it out of the list entirely.
  const candidateRows = await database
    .select({
      id: candidateProfile.id,
      displayName: candidateProfile.displayName,
    })
    .from(candidateProfile)
    .where(inArray(candidateProfile.id, candidateProfileIds));
  const candidateNameById = new Map(
    candidateRows.map(
      (row) => [row.id, toCandidateDisplayName(row.displayName)] as const,
    ),
  );

  return rows.map((row) => {
    const status = toAssessmentStatus(row.status);
    return {
      id: row.id,
      status,
      briefId: row.briefId,
      briefTitle: briefTitleById.get(row.briefId) ?? "",
      candidateName: candidateNameById.get(row.candidateProfileId) ?? "",
      dueAt: row.dueAt,
      isOverdue: isAssessmentOverdue({ status, dueAt: row.dueAt, now }),
      milestones: toAssessmentMilestones(row),
      updatedAt: row.updatedAt,
    };
  });
}
