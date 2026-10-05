import { and, count, eq } from "drizzle-orm";
import { NANO_USD_PER_USD } from "@/lib/constants/ai-keys";
import { ASSESSMENT_LEGACY_TIME_ZONE } from "@/lib/constants/assessments";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import { AssessmentKind, AssessmentStatus } from "@/lib/enums/assessments";
import {
  AssessmentKindMismatchError,
  AssessmentNotFoundError,
} from "@/lib/errors/assessments";
import { toAiKeyProviders } from "@/lib/helpers/ai-key/to-ai-key-providers";
import { resolveFollowUpDisclosure } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-disclosure";
import { summarizePinnedFollowUp } from "@/lib/helpers/assessment-follow-ups/summarize-pinned-follow-up";
import { isAssessmentOverdue } from "@/lib/helpers/assessments/is-assessment-overdue";
import { isEmptySubmission } from "@/lib/helpers/assessments/is-empty-submission";
import { resolveStartEligibility } from "@/lib/helpers/assessments/resolve-start-eligibility";
import { resolveRecordingConsent } from "@/lib/helpers/assessment-recordings/resolve-recording-consent";
import { resolveEnvironmentDisclosureVersion } from "@/lib/helpers/assessments/resolve-environment-disclosure-version";
import { resolveVisibilityDisclosure } from "@/lib/helpers/assessments/resolve-visibility-disclosure";
import { toAssessmentKindFields } from "@/lib/helpers/assessments/to-assessment-kind-fields";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import { toCandidateSuccessCriteria } from "@/lib/helpers/assessments/to-candidate-success-criteria";
import { resolveSimulationCallRecordingConsent } from "@/lib/helpers/simulations/resolve-simulation-call-recording-consent";
import { resolveSimulationDisclosure } from "@/lib/helpers/simulations/resolve-simulation-disclosure";
import { toCandidateSimulationExercise } from "@/lib/helpers/simulations/to-candidate-simulation-exercise";
import {
  toAssessmentRepositoryStatus,
  toAssessmentStatus,
} from "@/lib/helpers/assessments/to-assessment-status";
import type {
  AssessmentBusinessDetail,
  AssessmentCandidateDetail,
  CodeCandidateAssessmentFields,
  SimulationCandidateAssessmentFields,
} from "@/lib/types/assessments";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import type { Assessment } from "@/server/db/types";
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
import { readCandidateAiKey } from "@/server/services/ai-key/read-candidate-ai-key";
import { readFollowUpSummary } from "@/server/services/assessment-follow-ups/helpers";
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

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Each kind reads the shared disclosure and consent columns against its own
// versions. A simulation sends only the candidate projection of its exercise.
/** The candidate fields that differ by kind. */
function toCandidateKindFields(
  row: Assessment,
): CodeCandidateAssessmentFields | SimulationCandidateAssessmentFields {
  const kindFields = toAssessmentKindFields(row);
  switch (kindFields.kind) {
    case AssessmentKind.Code:
      return {
        ...kindFields,
        // Before acceptance nothing is stamped, so the preview falls back to the
        // version this environment will be accepted under.
        disclosure: resolveVisibilityDisclosure(
          row.disclosureVersion ??
            resolveEnvironmentDisclosureVersion({
              environment: kindFields.environment,
              screenRecordingRequired: row.screenRecordingRequired,
            }),
        ),
        recordingConsent: row.screenRecordingRequired
          ? resolveRecordingConsent(row.recordingConsentVersion)
          : null,
        successCriteria: toCandidateSuccessCriteria(row.successCriteria),
      };
    case AssessmentKind.Simulation: {
      const [exercise] = row.exercises ?? [];
      if (!exercise) {
        throw new AssessmentKindMismatchError(
          "A job simulation must carry its exercise",
        );
      }
      return {
        ...kindFields,
        disclosure: resolveSimulationDisclosure(row.disclosureVersion),
        recordingConsent: resolveSimulationCallRecordingConsent(
          row.recordingConsentVersion,
        ),
        simulation: toCandidateSimulationExercise(exercise),
      };
    }
    default: {
      const unhandled: never = kindFields;
      throw new Error(`Unhandled assessment kind: ${String(unhandled)}`);
    }
  }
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
  const aiKeyProviders = toAiKeyProviders(row.aiKeyProviders);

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
    ...toAssessmentKindFields(row),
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
    pinnedFollowUp: summarizePinnedFollowUp(row),
    followUp: await readFollowUpSummary({ assessment: row, database }),
    isRecordingRequired: row.screenRecordingRequired,
    aiSpend:
      aiKeyProviders.length === 0 || row.aiBudgetUsd === null
        ? null
        : {
            providers: aiKeyProviders,
            budgetUsd: row.aiBudgetUsd,
            spentUsd: row.aiSpentNanoUsd / NANO_USD_PER_USD,
          },
    successCriteria: row.successCriteria,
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
  const pinnedFollowUp = summarizePinnedFollowUp(row);
  const format = toAssessmentFormat(row.format);
  const kindFields = toCandidateKindFields(row);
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
    ...kindFields,
    format,
    timeLimitMinutes: row.timeLimitMinutes,
    startWindowHours: row.startWindowHours,
    startBy: row.startBy,
    startedAt: row.startedAt,
    isScreenRecorded: row.screenRecordingRequired,
    submittedAt: row.submittedAt,
    collectionReason: readAssessmentCollectionReason(row),
    startEligibility: resolveStartEligibility({
      kind: kindFields.kind,
      status,
      startBy: row.startBy,
      repositoryStatus: repository
        ? toAssessmentRepositoryStatus(repository.status)
        : null,
      isRecordingRequired: row.screenRecordingRequired,
      isRecordingLive: liveRecording !== null,
      now,
    }),
    hasLinkedGithub: linked !== undefined,
    hasProvisioningFailed: row.provisioningError !== null,
    submissionHeadSha: row.submissionHeadSha,
    repository: repository ? toAssessmentRepositoryView(repository) : null,
    pinnedFollowUp,
    followUpDisclosure:
      pinnedFollowUp === null
        ? null
        : resolveFollowUpDisclosure(row.followUpDisclosureVersion),
    followUp: await readFollowUpSummary({ assessment: row, database }),
    aiKeyProviders: toAiKeyProviders(row.aiKeyProviders),
    aiKey: await readCandidateAiKey(row),
  };
}
