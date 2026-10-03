import { eq } from "drizzle-orm";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { CaptureScopeKind } from "@/lib/enums/capture";
import {
  AssessmentFollowUpClosedError,
  AssessmentFollowUpNotFoundError,
} from "@/lib/errors/assessment-follow-ups";
import {
  AssessmentRecordingConsentRequiredError,
  AssessmentRecordingNotLiveError,
} from "@/lib/errors/assessment-recordings";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { toAssessmentFollowUpStatus } from "@/lib/helpers/assessment-follow-ups/to-assessment-follow-up-status";
import { isDeadlinePassed } from "@/lib/helpers/assessments/is-deadline-passed";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentFollowUp,
  assessmentFollowUpAnswer,
} from "@/server/db/schema";
import { lockFollowUpByAssessmentId } from "@/server/services/assessment-follow-ups/helpers";
import { transitionFollowUp } from "@/server/services/assessment-follow-ups/transition-follow-up";
import { findLiveRecording } from "@/server/services/assessment-recordings/helpers";
import { lockAssessmentForCandidate } from "@/server/services/assessments/helpers";
import { createCaptureScope } from "@/server/services/capture/create-capture-scope";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StartFollowUpInput = {
  userId: string;
  assessmentId: string;
  /** Server receipt time of the request; the take limit runs from here. */
  startedAt: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The take begins before this, so no answered second goes unrecorded; the first
// question opens in the same write, which is what sends its prompt. A repeat is a no-op.
/** Start a consented follow-up's clock once its recording is capturing. */
export async function startFollowUp({
  userId,
  assessmentId,
  startedAt,
  database = db,
}: StartFollowUpInput): Promise<void> {
  await database.transaction(async (transaction) => {
    const locked = await lockAssessmentForCandidate({
      userId,
      assessmentId,
      database: transaction,
    });
    if (!locked) throw new AssessmentNotFoundError();

    const followUp = await lockFollowUpByAssessmentId({
      assessmentId,
      database: transaction,
    });
    if (!followUp) throw new AssessmentFollowUpNotFoundError();

    const status = toAssessmentFollowUpStatus(followUp.status);
    if (status === AssessmentFollowUpStatus.InProgress) return;
    const [firstQuestion] = locked.followUpQuestions ?? [];
    if (
      toAssessmentStatus(locked.status) !== AssessmentStatus.Submitted ||
      status !== AssessmentFollowUpStatus.Pending ||
      firstQuestion === undefined ||
      isDeadlinePassed({ deadline: followUp.dueAt, now: startedAt })
    ) {
      throw new AssessmentFollowUpClosedError();
    }
    if (followUp.consentedAt === null) {
      throw new AssessmentRecordingConsentRequiredError();
    }

    const liveRecording = await findLiveRecording({
      assessmentId,
      kind: AssessmentRecordingKind.FollowUp,
      database: transaction,
    });
    if (!liveRecording) throw new AssessmentRecordingNotLiveError();

    await transitionFollowUp({
      followUpId: followUp.id,
      to: AssessmentFollowUpStatus.InProgress,
      expectedFrom: AssessmentFollowUpStatus.Pending,
      milestoneAt: startedAt,
      database: transaction,
    });
    await createCaptureScope({
      subject: { kind: CaptureScopeKind.FollowUp, followUpId: followUp.id },
      attempt: locked,
      startedAt,
      database: transaction,
    });
    await transaction
      .update(assessmentFollowUp)
      .set({ recordingId: liveRecording.id })
      .where(eq(assessmentFollowUp.id, followUp.id));
    await transaction
      .insert(assessmentFollowUpAnswer)
      .values({
        followUpId: followUp.id,
        questionId: firstQuestion.id,
        startedAt,
      })
      .onConflictDoNothing();
  });
}
