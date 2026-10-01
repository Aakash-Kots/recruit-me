import type { Octokit } from "@octokit/rest";
import { addMilliseconds } from "date-fns";
import { and, eq, inArray } from "drizzle-orm";
import { ASSESSMENT_RECORDING_UPLOAD_GRACE_MS } from "@/lib/constants/assessment-recordings";
import { ASSESSMENT_LEGACY_TIME_ZONE } from "@/lib/constants/assessments";
import { INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZE } from "@/lib/constants/inngest-events";
import type {
  AssessmentClockState,
  AssessmentCollectionReason,
} from "@/lib/enums/assessments";
import { isAssessmentOverdue } from "@/lib/helpers/assessments/is-assessment-overdue";
import { resolveAssessmentClock } from "@/lib/helpers/assessments/resolve-assessment-clock";
import { toAssessmentCollectionReason } from "@/lib/helpers/assessments/to-assessment-collection-reason";
import { toAssessmentKindFields } from "@/lib/helpers/assessments/to-assessment-kind-fields";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import {
  toAssessmentRepositoryStatus,
  toAssessmentStatus,
} from "@/lib/helpers/assessments/to-assessment-status";
import { splitRepositoryFullName } from "@/lib/helpers/github/split-repository-full-name";
import type { AssessmentRecordingFinalizeEvent } from "@/lib/schemas";
import type {
  AssessmentMilestones,
  AssessmentRepositoryView,
  AssessmentSummary,
} from "@/lib/types/assessments";
import type { DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentInvitation,
  assessmentRepository,
  candidateProfile,
  githubAppInstallation,
  roleAssessment,
  user,
} from "@/server/db/schema";
import type {
  Assessment,
  AssessmentInvitation,
  AssessmentRepository,
} from "@/server/db/types";
import { toGithubRestError } from "@/server/github/to-github-rest-error";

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

type FindAssessmentByIdInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

type FindAssessmentRepositoryInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

type ReadAssessmentClockInput = {
  row: Assessment;
  now: Date;
  database: DbOrTransaction;
};

type AssessmentClockReading = {
  clock: AssessmentClockState;
  /** Null for a legacy assessment; returned so callers need not read it twice. */
  invitation: AssessmentInvitation | null;
};

type ReadAssessmentSummariesInput = {
  rows: Assessment[];
  database: DbOrTransaction;
};

type IsCandidateCollaboratorInput = {
  octokit: Octokit;
  repository: AssessmentRepository;
};

type AssessmentGithubContext = {
  repository: AssessmentRepository;
  /** GitHub's own numeric installation id, the one that mints a token. */
  installationId: string;
};

type BuildRecordingFinalizeEventInput = {
  assessmentId: string;
  submittedAt: Date;
};

type RecordingFinalizeEvent = {
  id: string;
  name: typeof INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZE;
  data: AssessmentRecordingFinalizeEvent;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Unscoped: for jobs acting on an event they were sent, never for a request. The
// caller has already authorised, or is the platform itself.
/** One assessment by id alone, or null when there is no such row. */
export async function findAssessmentById({
  assessmentId,
  database,
}: FindAssessmentByIdInput): Promise<Assessment | null> {
  const [row] = await database
    .select()
    .from(assessment)
    .where(eq(assessment.id, assessmentId))
    .limit(1);

  return row ?? null;
}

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

// A pending invitation is not a collaborator: GitHub answers 404 until the
// candidate accepts it, and Octokit throws on that 404 rather than returning it.
/** Whether GitHub lists the candidate as a collaborator on their repository now. */
export async function isCandidateCollaborator({
  octokit,
  repository,
}: IsCandidateCollaboratorInput): Promise<boolean> {
  const { ownerLogin, repositoryName } = splitRepositoryFullName(
    repository.fullName,
  );

  return octokit.repos
    .checkCollaborator({
      owner: ownerLogin,
      repo: repositoryName,
      username: repository.candidateGithubLogin,
    })
    .then(() => true)
    .catch((error: unknown) => {
      if (Reflect.get(error as object, "status") === 404) return false;
      throw toGithubRestError(error);
    });
}

/** Which deadline blocks an assessment at `now`, with the invitation it was judged against. */
export async function readAssessmentClock({
  row,
  now,
  database,
}: ReadAssessmentClockInput): Promise<AssessmentClockReading> {
  const [invitationRow] = await database
    .select()
    .from(assessmentInvitation)
    .where(eq(assessmentInvitation.assessmentId, row.id))
    .limit(1);
  const invitation = invitationRow ?? null;
  const clock = resolveAssessmentClock({
    assessment: {
      status: toAssessmentStatus(row.status),
      dueAt: row.dueAt,
      startBy: row.startBy,
    },
    invitation,
    now,
  });

  return { clock, invitation };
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

// The id is deterministic, so a collect that re-sends after a lost race is
// dropped by Inngest's deduplication.
/** The event that finalizes a collected attempt's work-session recording once its upload grace runs out. */
export function buildRecordingFinalizeEvent({
  assessmentId,
  submittedAt,
}: BuildRecordingFinalizeEventInput): RecordingFinalizeEvent {
  return {
    id: `assessment-recording-finalize-${assessmentId}`,
    name: INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZE,
    data: {
      assessmentId,
      finalizeAt: addMilliseconds(
        submittedAt,
        ASSESSMENT_RECORDING_UPLOAD_GRACE_MS,
      ).toISOString(),
    },
  };
}

// An uncollected row has no reason yet; a collected one whose column predates
// the reason reads as submitted.
/** Who collected an assessment's submission, or null while it is uncollected. */
export function readAssessmentCollectionReason(
  row: Assessment,
): AssessmentCollectionReason | null {
  return row.submittedAt === null
    ? null
    : toAssessmentCollectionReason(row.collectionReason);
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

// One extra query each for role assessments, candidate names and invitations rather
// than a wide join per row, so the list page and the issue action share one
// shape without repeating the join. Overdue is judged at the moment of read.
/** Turn assessment rows into the summaries the business list renders. */
export async function readAssessmentSummaries({
  rows,
  database,
}: ReadAssessmentSummariesInput): Promise<AssessmentSummary[]> {
  if (rows.length === 0) return [];
  const now = new Date();

  const candidateProfileIds = [
    ...new Set(rows.map((row) => row.candidateProfileId)),
  ];

  const hostedRows = await database
    .select({
      id: roleAssessment.id,
      title: roleAssessment.title,
      expectedHours: roleAssessment.expectedHours,
    })
    .from(roleAssessment)
    .where(
      inArray(roleAssessment.id, [
        ...new Set(rows.map((row) => row.roleAssessmentId)),
      ]),
    );
  const hostedById = new Map(hostedRows.map((row) => [row.id, row] as const));

  const candidateRows = await database
    .select({ id: candidateProfile.id, name: user.name })
    .from(candidateProfile)
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .where(inArray(candidateProfile.id, candidateProfileIds));
  const candidateNameById = new Map(
    candidateRows.map((row) => [row.id, row.name] as const),
  );

  const invitationRows = await database
    .select()
    .from(assessmentInvitation)
    .where(
      inArray(
        assessmentInvitation.assessmentId,
        rows.map((row) => row.id),
      ),
    );
  const invitationByAssessmentId = new Map(
    invitationRows.map((row) => [row.assessmentId, row] as const),
  );

  return rows.map((row) => {
    const status = toAssessmentStatus(row.status);
    const format = toAssessmentFormat(row.format);
    const invitation = invitationByAssessmentId.get(row.id) ?? null;
    const hosted = hostedById.get(row.roleAssessmentId);
    return {
      id: row.id,
      roleCandidateId: row.roleCandidateId,
      status,
      roleAssessmentId: row.roleAssessmentId,
      briefTitle: hosted?.title ?? "",
      roleAssessmentVersion: row.roleAssessmentVersion,
      expectedHours: hosted?.expectedHours ?? 0,
      candidateName: candidateNameById.get(row.candidateProfileId) ?? "",
      ...toAssessmentKindFields(row),
      format,
      dueAt: row.dueAt,
      startBy: row.startBy,
      isOverdue: isAssessmentOverdue({
        format,
        clock: resolveAssessmentClock({
          assessment: { status, dueAt: row.dueAt, startBy: row.startBy },
          invitation,
          now,
        }),
      }),
      collectionReason: readAssessmentCollectionReason(row),
      invitationExpiresAt: invitation?.expiresAt ?? null,
      displayTimeZone: invitation?.timeZone ?? ASSESSMENT_LEGACY_TIME_ZONE,
      milestones: toAssessmentMilestones(row),
      updatedAt: row.updatedAt,
    };
  });
}
