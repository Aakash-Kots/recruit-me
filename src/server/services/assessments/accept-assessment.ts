import { eq } from "drizzle-orm";
import { ASSESSMENT_FOLLOW_UP_DISCLOSURE_VERSION } from "@/lib/constants/assessment-follow-ups";
import { ASSESSMENT_LEGACY_TIME_ZONE } from "@/lib/constants/assessments";
import { ASSESSMENT_RECORDING_CONSENT_VERSION } from "@/lib/constants/assessment-recordings";
import {
  INNGEST_EVENT_ASSESSMENT_PROVISION,
  INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED,
} from "@/lib/constants/inngest-events";
import {
  AssessmentClockState,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { resolveAcceptedDueAt } from "@/lib/helpers/assessments/resolve-accepted-due-at";
import { resolveAssessmentClock } from "@/lib/helpers/assessments/resolve-assessment-clock";
import { resolveEnvironmentDisclosureVersion } from "@/lib/helpers/assessments/resolve-environment-disclosure-version";
import { resolveStartBy } from "@/lib/helpers/assessments/resolve-start-by";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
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

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The GitHub check is a gate, not a side effect: without a login to invite there
// is nobody to provision the repository for, so the assessment stays invited and
// the candidate is sent to link first. A take-home's deadline is fixed at
// acceptance from the role assessment's window unless the company pinned a date
// at issue; a timed assessment instead gets the instant it must be started by.
// An attempt that records its screen needs the candidate's consent, stamped here.
/** Accept an invitation, then enqueue provisioning and, for a timed row, its start-window expiry. */
export async function acceptAssessment({
  userId,
  assessmentId,
  acknowledgedRecording,
  requestedAt,
  database = db,
}: AcceptAssessmentInput): Promise<void> {
  const { startBy } = await database.transaction(async (transaction) => {
    const locked = await lockAssessmentForCandidate({
      userId,
      assessmentId,
      database: transaction,
    });
    if (!locked) throw new AssessmentNotFoundError();
    if (locked.status !== AssessmentStatus.Invited) {
      throw new AssessmentInvalidTransitionError();
    }
    if (locked.screenRecordingRequired && !acknowledgedRecording) {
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

    const [linked] = await transaction
      .select({ id: githubAccount.id })
      .from(githubAccount)
      .where(eq(githubAccount.candidateProfileId, locked.candidateProfileId))
      .limit(1);
    if (!linked) throw new AssessmentGithubNotLinkedError();

    const timeZone = invitation?.timeZone ?? ASSESSMENT_LEGACY_TIME_ZONE;
    // Timed fields are read from the row pinned at issue, never the live brief.
    const deadline: AcceptedDeadline =
      toAssessmentFormat(locked.format) === AssessmentFormat.Timed
        ? {
            dueAt: null,
            startBy: resolveStartBy({
              acceptedAt: requestedAt,
              startWindowHours: locked.startWindowHours,
              invitationExpiresAt: invitation?.expiresAt ?? null,
              timeZone,
            }),
          }
        : {
            dueAt: await resolveTakeHomeDueAt({
              locked,
              acceptedAt: requestedAt,
              timeZone,
              database: transaction,
            }),
          };

    await transitionAssessment({
      assessmentId,
      to: AssessmentStatus.Accepted,
      expectedFrom: AssessmentStatus.Invited,
      ...deadline,
      disclosureVersion: resolveEnvironmentDisclosureVersion({
        environment: toAssessmentEnvironment(locked.environment),
        screenRecordingRequired: locked.screenRecordingRequired,
      }),
      ...(locked.screenRecordingRequired
        ? { recordingConsentVersion: ASSESSMENT_RECORDING_CONSENT_VERSION }
        : {}),
      ...(locked.followUpQuestions === null
        ? {}
        : { followUpDisclosureVersion: ASSESSMENT_FOLLOW_UP_DISCLOSURE_VERSION }),
      milestoneAt: requestedAt,
      database: transaction,
    });
    return deadline;
  });

  // Sent after the row is committed so a replay of the run never races the write
  // it depends on. The ids dedupe a double-accept into one run of each; a timed
  // row also starts the job that expires it if nobody presses Start.
  await inngest.send([
    {
      id: `assessment-provision-${assessmentId}`,
      name: INNGEST_EVENT_ASSESSMENT_PROVISION,
      data: { assessmentId },
    },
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
