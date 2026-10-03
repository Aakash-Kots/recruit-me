import { eq } from "drizzle-orm";
import { ASSESSMENT_FOLLOW_UP_DISCLOSURE_VERSION } from "@/lib/constants/assessment-follow-ups";
import { ASSESSMENT_LEGACY_TIME_ZONE } from "@/lib/constants/assessments";
import { ASSESSMENT_RECORDING_CONSENT_VERSION } from "@/lib/constants/assessment-recordings";
import {
  INNGEST_EVENT_ASSESSMENT_PROVISION,
  INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED,
} from "@/lib/constants/inngest-events";
import {
  SIMULATION_CALL_RECORDING_CONSENT_VERSION,
  SIMULATION_DISCLOSURE_VERSION,
} from "@/lib/constants/simulations";
import {
  type AssessmentEnvironment,
  AssessmentClockState,
  AssessmentFormat,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { CaptureScopeKind } from "@/lib/enums/capture";
import { resolveAcceptedDueAt } from "@/lib/helpers/assessments/resolve-accepted-due-at";
import { resolveAssessmentClock } from "@/lib/helpers/assessments/resolve-assessment-clock";
import { resolveEnvironmentDisclosureVersion } from "@/lib/helpers/assessments/resolve-environment-disclosure-version";
import { resolveStartBy } from "@/lib/helpers/assessments/resolve-start-by";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import { toAssessmentKindFields } from "@/lib/helpers/assessments/to-assessment-kind-fields";
import {
  AssessmentDeadlinePassedError,
  AssessmentGithubNotLinkedError,
  AssessmentInvalidTransitionError,
  AssessmentInvitationExpiredError,
  AssessmentNotFoundError,
} from "@/lib/errors/assessments";
import { AssessmentRecordingConsentRequiredError } from "@/lib/errors/assessment-recordings";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubAccount, roleAssessment } from "@/server/db/schema";
import type { Assessment } from "@/server/db/types";
import {
  lockAssessmentForCandidate,
  readAssessmentClock,
} from "@/server/services/assessments/helpers";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";
import { createCaptureScope } from "@/server/services/capture/create-capture-scope";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AcceptAssessmentInput = {
  userId: string;
  assessmentId: string;
  /** Whether the candidate agreed to the recording; required when the attempt records. */
  acknowledgedRecording: boolean;
  /** Server receipt time of the request; the decision is judged at it. */
  requestedAt: Date;
  database?: DbOrTransaction;
};

type ResolveTakeHomeDueAtInput = {
  locked: Assessment;
  acceptedAt: Date;
  timeZone: string;
  database: DbOrTransaction;
};

// What accept writes beside the status: a take-home's due date, or a timed
// assessment's start-by with no due date until Start.
type AcceptedDeadline = {
  dueAt: Date | null;
  startBy?: Date;
};

/** What accepting one attempt reads, whatever its kind. */
type AcceptAttemptInput = {
  locked: Assessment;
  requestedAt: Date;
  invitationExpiresAt: Date | null;
  timeZone: string;
  database: DbOrTransaction;
};

type AcceptCodeAttemptInput = AcceptAttemptInput & {
  environment: AssessmentEnvironment;
};

/** What the accept leaves for the events sent once it commits. */
type AcceptedAttempt = {
  /** Whether a repository must be provisioned before the candidate can start. */
  needsProvisioning: boolean;
  startBy?: Date;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Reads the role assessment's current window, so a settings change made after
// issue still applies to an invitation not yet accepted.
/** A take-home's due date: the pinned date, or the role assessment's window from acceptance. */
async function resolveTakeHomeDueAt({
  locked,
  acceptedAt,
  timeZone,
  database,
}: ResolveTakeHomeDueAtInput): Promise<Date> {
  const [hosted] = await database
    .select({ deadlineDays: roleAssessment.deadlineDays })
    .from(roleAssessment)
    .where(eq(roleAssessment.id, locked.roleAssessmentId))
    .limit(1);
  if (!hosted) throw new RoleAssessmentNotFoundError();

  const dueAt = resolveAcceptedDueAt({
    pinnedDueAt: locked.dueAt,
    acceptedAt,
    deadlineDays: hosted.deadlineDays,
    timeZone,
  });

  // Only a legacy pinned date can already be past here: a new pinned date is
  // never earlier than the invitation expiry checked by the caller.
  if (
    resolveAssessmentClock({
      assessment: { status: AssessmentStatus.Accepted, dueAt, startBy: null },
      invitation: null,
      now: acceptedAt,
    }) === AssessmentClockState.DeadlinePassed
  ) {
    throw new AssessmentDeadlinePassedError();
  }
  return dueAt;
}

// The GitHub check is a gate, not a side effect: without a login to invite there
// is nobody to provision the repository for, so the assessment stays invited and
// the candidate is sent to link first.
/** Accept a coding task: fix its deadline and stamp the disclosures it was accepted under. */
async function acceptCodeAttempt({
  locked,
  environment,
  requestedAt,
  invitationExpiresAt,
  timeZone,
  database,
}: AcceptCodeAttemptInput): Promise<AcceptedAttempt> {
  const [linked] = await database
    .select({ id: githubAccount.id })
    .from(githubAccount)
    .where(eq(githubAccount.candidateProfileId, locked.candidateProfileId))
    .limit(1);
  if (!linked) throw new AssessmentGithubNotLinkedError();

  // Timed fields are read from the row pinned at issue, never the live brief.
  const deadline: AcceptedDeadline =
    toAssessmentFormat(locked.format) === AssessmentFormat.Timed
      ? {
          dueAt: null,
          startBy: resolveStartBy({
            acceptedAt: requestedAt,
            startWindowHours: locked.startWindowHours,
            invitationExpiresAt,
            timeZone,
          }),
        }
      : {
          dueAt: await resolveTakeHomeDueAt({
            locked,
            acceptedAt: requestedAt,
            timeZone,
            database,
          }),
        };

  const accepted = await transitionAssessment({
    assessmentId: locked.id,
    to: AssessmentStatus.Accepted,
    expectedFrom: AssessmentStatus.Invited,
    ...deadline,
    disclosureVersion: resolveEnvironmentDisclosureVersion({
      environment,
      screenRecordingRequired: locked.screenRecordingRequired,
    }),
    ...(locked.screenRecordingRequired
      ? { recordingConsentVersion: ASSESSMENT_RECORDING_CONSENT_VERSION }
      : {}),
    ...(locked.followUpQuestions === null
      ? {}
      : { followUpDisclosureVersion: ASSESSMENT_FOLLOW_UP_DISCLOSURE_VERSION }),
    milestoneAt: requestedAt,
    database,
  });
  await createCaptureScope({
    subject: { kind: CaptureScopeKind.Assessment, assessmentId: locked.id },
    attempt: accepted,
    startedAt: requestedAt,
    database,
  });
  return { needsProvisioning: true, startBy: deadline.startBy };
}

// A simulation has nothing to provision, so it is ready the moment it is
// accepted: both moves land in the caller's transaction, stamped at one instant.
/** Accept a job simulation: stamp its disclosure and call consent, and make it ready to start. */
async function acceptSimulationAttempt({
  locked,
  requestedAt,
  invitationExpiresAt,
  timeZone,
  database,
}: AcceptAttemptInput): Promise<AcceptedAttempt> {
  const startBy = resolveStartBy({
    acceptedAt: requestedAt,
    startWindowHours: locked.startWindowHours,
    invitationExpiresAt,
    timeZone,
  });

  const accepted = await transitionAssessment({
    assessmentId: locked.id,
    to: AssessmentStatus.Accepted,
    expectedFrom: AssessmentStatus.Invited,
    dueAt: null,
    startBy,
    disclosureVersion: SIMULATION_DISCLOSURE_VERSION,
    recordingConsentVersion: SIMULATION_CALL_RECORDING_CONSENT_VERSION,
    milestoneAt: requestedAt,
    database,
  });
  await createCaptureScope({
    subject: { kind: CaptureScopeKind.Assessment, assessmentId: locked.id },
    attempt: accepted,
    startedAt: requestedAt,
    database,
  });
  await transitionAssessment({
    assessmentId: locked.id,
    to: AssessmentStatus.Ready,
    expectedFrom: AssessmentStatus.Accepted,
    milestoneAt: requestedAt,
    database,
  });
  return { needsProvisioning: false, startBy };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A take-home's deadline is fixed at acceptance from the role assessment's
// window unless the company pinned a date at issue; a timed assessment or a job
// simulation instead gets the instant it must be started by. An attempt that
// records its screen or its call needs the candidate's consent, stamped here.
/** Accept an invitation, then enqueue provisioning for a coding task and, for a timed row, its start-window expiry. */
export async function acceptAssessment({
  userId,
  assessmentId,
  acknowledgedRecording,
  requestedAt,
  database = db,
}: AcceptAssessmentInput): Promise<void> {
  const { needsProvisioning, startBy } = await database.transaction(
    async (transaction) => {
      const locked = await lockAssessmentForCandidate({
        userId,
        assessmentId,
        database: transaction,
      });
      if (!locked) throw new AssessmentNotFoundError();
      if (locked.status !== AssessmentStatus.Invited) {
        throw new AssessmentInvalidTransitionError();
      }
      const kindFields = toAssessmentKindFields(locked);
      const isRecorded =
        kindFields.kind === AssessmentKind.Simulation ||
        locked.screenRecordingRequired;
      if (isRecorded && !acknowledgedRecording) {
        throw new AssessmentRecordingConsentRequiredError();
      }

      const { clock, invitation } = await readAssessmentClock({
        row: locked,
        now: requestedAt,
        database: transaction,
      });
      if (clock === AssessmentClockState.InvitationExpired) {
        throw new AssessmentInvitationExpiredError();
      }

      const attempt: AcceptAttemptInput = {
        locked,
        requestedAt,
        invitationExpiresAt: invitation?.expiresAt ?? null,
        timeZone: invitation?.timeZone ?? ASSESSMENT_LEGACY_TIME_ZONE,
        database: transaction,
      };
      switch (kindFields.kind) {
        case AssessmentKind.Code:
          return acceptCodeAttempt({
            ...attempt,
            environment: kindFields.environment,
          });
        case AssessmentKind.Simulation:
          return acceptSimulationAttempt(attempt);
        default: {
          const unhandled: never = kindFields;
          throw new Error(
            `Unhandled assessment kind: ${JSON.stringify(unhandled)}`,
          );
        }
      }
    },
  );

  // Sent after the row is committed so a replay of the run never races the write
  // it depends on. The ids dedupe a double-accept into one run of each; a timed
  // row also starts the job that expires it if nobody presses Start.
  await inngest.send([
    ...(needsProvisioning
      ? [
          {
            id: `assessment-provision-${assessmentId}`,
            name: INNGEST_EVENT_ASSESSMENT_PROVISION as typeof INNGEST_EVENT_ASSESSMENT_PROVISION,
            data: { assessmentId },
          },
        ]
      : []),
    ...(startBy === undefined
      ? []
      : [
          {
            id: `assessment-start-window-${assessmentId}`,
            name: INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED as typeof INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED,
            data: { assessmentId, startBy: startBy.toISOString() },
          },
        ]),
  ]);
}
