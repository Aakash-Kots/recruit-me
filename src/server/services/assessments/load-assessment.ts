import { and, count, eq } from "drizzle-orm";
import { ASSESSMENT_LEGACY_TIME_ZONE } from "@/lib/constants/assessments";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { resolveFollowUpDisclosure } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-disclosure";
import { summarizePinnedFollowUp } from "@/lib/helpers/assessment-follow-ups/summarize-pinned-follow-up";
import { isAssessmentOverdue } from "@/lib/helpers/assessments/is-assessment-overdue";
import { isEmptySubmission } from "@/lib/helpers/assessments/is-empty-submission";
import { resolveStartEligibility } from "@/lib/helpers/assessments/resolve-start-eligibility";
import { resolveRecordingConsent } from "@/lib/helpers/assessment-recordings/resolve-recording-consent";
import { resolveEnvironmentDisclosureVersion } from "@/lib/helpers/assessments/resolve-environment-disclosure-version";
import { resolveVisibilityDisclosure } from "@/lib/helpers/assessments/resolve-visibility-disclosure";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import {
  toAssessmentRepositoryStatus,
  toAssessmentStatus,
} from "@/lib/helpers/assessments/to-assessment-status";
import type { AssessmentFollowUpSummary } from "@/lib/types/assessment-follow-ups";
import type {
  AssessmentBusinessDetail,
  AssessmentCandidateDetail,
} from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentCommit,
  candidateProfile,
  githubAccount,
  roleCandidate,
  organization,
  role,
  roleAssessment,
  user,
} from "@/server/db/schema";
import type { Assessment } from "@/server/db/types";
import {
  findFollowUpByAssessmentId,
  toAssessmentFollowUpSummary,
} from "@/server/services/assessment-follow-ups/helpers";
import {
  findAssessmentForCandidate,
  findAssessmentForOrganization,
  findAssessmentRepository,
  readAssessmentClock,
  readAssessmentCollectionReason,
  toAssessmentMilestones,
  toAssessmentRepositoryView,
} from "@/server/services/assessments/helpers";
import { findLiveRecording } from "@/server/services/assessment-recordings/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadBusinessAssessmentInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

type LoadCandidateAssessmentInput = {
  userId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

type LoadFollowUpSummaryInput = {
  row: Assessment;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The follow-up a submission opened, as both detail pages read it. */
async function loadFollowUpSummary({
  row,
  database,
}: LoadFollowUpSummaryInput): Promise<AssessmentFollowUpSummary | null> {
  const followUp = await findFollowUpByAssessmentId({
    assessmentId: row.id,
    database,
  });
  if (!followUp) return null;
  return toAssessmentFollowUpSummary({
    followUp,
    questions: row.followUpQuestions ?? [],
  });
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The workspace view: milestones, the pinned assessment version, the repository link,
// and the invitation's expiry. isOverdue is judged at read, for display only.
/** Everything the business assessment detail page reads. */
export async function loadBusinessAssessment({
  organizationId,
  actorUserId,
  assessmentId,
  database = dbRead,
}: LoadBusinessAssessmentInput): Promise<AssessmentBusinessDetail> {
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

  const [hosted] = await database
    .select({
      title: roleAssessment.title,
      expectedHours: roleAssessment.expectedHours,
    })
    .from(roleAssessment)
    .where(eq(roleAssessment.id, row.roleAssessmentId))
    .limit(1);

  const [candidate] = await database
    .select({ name: user.name, image: user.image })
    .from(candidateProfile)
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .where(eq(candidateProfile.id, row.candidateProfileId))
    .limit(1);

  const [roleCandidateRow] = await database
    .select({ roleId: roleCandidate.roleId, roleName: role.name })
    .from(roleCandidate)
    .innerJoin(role, eq(role.id, roleCandidate.roleId))
    .where(eq(roleCandidate.id, row.roleCandidateId))
    .limit(1);

  const repository = await findAssessmentRepository({ assessmentId, database });
  const [lateCommits] = repository
    ? await database
        .select({ total: count() })
        .from(assessmentCommit)
        .where(
          and(
            eq(assessmentCommit.assessmentRepositoryId, repository.id),
            eq(assessmentCommit.afterDeadline, true),
          ),
        )
    : [];
  const { clock, invitation } = await readAssessmentClock({
    row,
    now: new Date(),
    database,
  });
  const status = toAssessmentStatus(row.status);
  const format = toAssessmentFormat(row.format);

  return {
    id: row.id,
    roleCandidateId: row.roleCandidateId,
    candidateProfileId: row.candidateProfileId,
    status,
    roleAssessmentId: row.roleAssessmentId,
    briefTitle: hosted?.title ?? "",
    roleAssessmentVersion: row.roleAssessmentVersion,
    expectedHours: hosted?.expectedHours ?? null,
    candidateName: candidate?.name ?? "",
    candidateImage: candidate?.image ?? null,
    disclosureVersion: row.disclosureVersion,
    environment: toAssessmentEnvironment(row.environment),
    format,
    dueAt: row.dueAt,
    startBy: row.startBy,
    isOverdue: isAssessmentOverdue({ format, clock }),
    submissionHeadSha: row.submissionHeadSha,
    isEmptySubmission: isEmptySubmission({
      submissionHeadSha: row.submissionHeadSha,
      baselineSha: repository?.baselineSha ?? null,
    }),
    collectionReason: readAssessmentCollectionReason(row),
    afterDeadlineCommitCount: lateCommits?.total ?? 0,
    provisioningError: row.provisioningError,
    milestones: toAssessmentMilestones(row),
    repository: repository ? toAssessmentRepositoryView(repository) : null,
    invitation:
      invitation === null
        ? null
        : { expiresAt: invitation.expiresAt, timeZone: invitation.timeZone },
    displayTimeZone: invitation?.timeZone ?? ASSESSMENT_LEGACY_TIME_ZONE,
    roleId: roleCandidateRow?.roleId ?? "",
    roleName: roleCandidateRow?.roleName ?? "",
    followUp: await loadFollowUpSummary({ row, database }),
    isRecordingRequired: row.screenRecordingRequired,
  };
}

// The candidate view: brief prose, the resolved disclosure, whether GitHub is
// linked, and the repository once provisioned. It never carries role candidate,
// notes, or score.
/** Everything the candidate assessment page reads. */
export async function loadCandidateAssessment({
  userId,
  assessmentId,
  database = dbRead,
}: LoadCandidateAssessmentInput): Promise<AssessmentCandidateDetail> {
  const row = await findAssessmentForCandidate({
    userId,
    assessmentId,
    database,
  });
  if (!row) throw new AssessmentNotFoundError();

  const [brief] = await database
    .select({
      title: roleAssessment.title,
      body: roleAssessment.body,
      expectedHours: roleAssessment.expectedHours,
      deadlineDays: roleAssessment.deadlineDays,
    })
    .from(roleAssessment)
    .where(eq(roleAssessment.id, row.roleAssessmentId))
    .limit(1);
  if (!brief) throw new AssessmentNotFoundError();

  const [workspace] = await database
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.id, row.organizationId))
    .limit(1);

  const [linked] = await database
    .select({ id: githubAccount.id })
    .from(githubAccount)
    .where(eq(githubAccount.candidateProfileId, row.candidateProfileId))
    .limit(1);

  const repository = await findAssessmentRepository({ assessmentId, database });
  const now = new Date();
  const { clock, invitation } = await readAssessmentClock({
    row,
    now,
    database,
  });
  const status = toAssessmentStatus(row.status);
  const environment = toAssessmentEnvironment(row.environment);
  const pinnedFollowUp = summarizePinnedFollowUp(row);
  const format = toAssessmentFormat(row.format);
  // Only a ready row that records can be waiting on a take, so nothing else pays
  // for the read.
  const liveRecording =
    status === AssessmentStatus.Ready && row.screenRecordingRequired
      ? await findLiveRecording({
          assessmentId,
          kind: AssessmentRecordingKind.WorkSession,
          database,
        })
      : null;

  return {
    id: row.id,
    status,
    workspaceName: workspace?.name ?? "",
    briefTitle: brief.title,
    briefBody: brief.body,
    expectedHours: brief.expectedHours,
    deadlineDays: brief.deadlineDays,
    dueAt: row.dueAt,
    isOverdue: isAssessmentOverdue({ format, clock }),
    invitationExpiresAt: invitation?.expiresAt ?? null,
    displayTimeZone: invitation?.timeZone ?? ASSESSMENT_LEGACY_TIME_ZONE,
    environment,
    format,
    timeLimitMinutes: row.timeLimitMinutes,
    startWindowHours: row.startWindowHours,
    startBy: row.startBy,
    startedAt: row.startedAt,
    submittedAt: row.submittedAt,
    collectionReason: readAssessmentCollectionReason(row),
    startEligibility: resolveStartEligibility({
      status,
      startBy: row.startBy,
      repositoryStatus: repository
        ? toAssessmentRepositoryStatus(repository.status)
        : null,
      isRecordingRequired: row.screenRecordingRequired,
      isRecordingLive: liveRecording !== null,
      now,
    }),
    // Before acceptance nothing is stamped, so the preview falls back to the
    // version this environment will be accepted under.
    disclosure: resolveVisibilityDisclosure(
      row.disclosureVersion ??
        resolveEnvironmentDisclosureVersion({
          environment,
          screenRecordingRequired: row.screenRecordingRequired,
        }),
    ),
    recordingConsent: row.screenRecordingRequired
      ? resolveRecordingConsent(row.recordingConsentVersion)
      : null,
    hasLinkedGithub: linked !== undefined,
    submissionHeadSha: row.submissionHeadSha,
    repository: repository ? toAssessmentRepositoryView(repository) : null,
    pinnedFollowUp,
    followUpDisclosure:
      pinnedFollowUp === null
        ? null
        : resolveFollowUpDisclosure(row.followUpDisclosureVersion),
    followUp: await loadFollowUpSummary({ row, database }),
  };
}
