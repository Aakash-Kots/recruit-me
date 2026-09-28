import { and, count, desc, eq } from "drizzle-orm";
import { ASSESSMENT_RECORDING_MAX_TAKES } from "@/lib/constants/assessment-recordings";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import {
  AssessmentRecordingEndReason,
  AssessmentRecordingKind,
  AssessmentRecordingStatus,
} from "@/lib/enums/assessment-recordings";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import {
  AssessmentRecordingConsentRequiredError,
  AssessmentRecordingTakeLimitError,
  AssessmentRecordingWindowClosedError,
} from "@/lib/errors/assessment-recordings";
import { isDeadlinePassed } from "@/lib/helpers/assessments/is-deadline-passed";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import type { BegunAssessmentRecording } from "@/lib/types/assessment-recordings";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentRecording,
  assessmentRecordingSegment,
} from "@/server/db/schema";
import type { Assessment } from "@/server/db/types";
import {
  lockFollowUpByAssessmentId,
  toAssessmentFollowUpSummary,
} from "@/server/services/assessment-follow-ups/helpers";
import { findLiveRecording } from "@/server/services/assessment-recordings/helpers";
import { lockAssessmentForCandidate } from "@/server/services/assessments/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BeginRecordingInput = {
  userId: string;
  assessmentId: string;
  kind: AssessmentRecordingKind;
  /** Server receipt time of the request; the take starts here. */
  now: Date;
  database?: DbOrTransaction;
};

type AssertRecordableInput = {
  locked: Assessment;
  now: Date;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A take begins while the row is still ready, because Start refuses to run the
// clock on a recording attempt until a take is capturing.
const RECORDABLE_STATUSES: readonly AssessmentStatus[] = [
  AssessmentStatus.Ready,
  AssessmentStatus.InProgress,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Only an attempt pinned to record, whose candidate consented at accept, may
// record its work session.
/** Throw unless the locked assessment may begin a work-session take at `now`. */
function assertWorkSessionRecordable({ locked }: AssertRecordableInput): void {
  if (!RECORDABLE_STATUSES.includes(toAssessmentStatus(locked.status))) {
    throw new AssessmentRecordingWindowClosedError();
  }
  if (!locked.screenRecordingRequired || locked.recordingConsentedAt === null) {
    throw new AssessmentRecordingConsentRequiredError();
  }
}

// A pending follow-up records only before its due date, so a take can begin
// ahead of Start; an in-progress one records until its take limit runs out.
/** Throw unless the locked assessment's follow-up may begin a take at `now`. */
async function assertFollowUpRecordable({
  locked,
  now,
  database,
}: AssertRecordableInput): Promise<void> {
  if (toAssessmentStatus(locked.status) !== AssessmentStatus.Submitted) {
    throw new AssessmentRecordingWindowClosedError();
  }
  const followUp = await lockFollowUpByAssessmentId({
    assessmentId: locked.id,
    database,
  });
  if (!followUp) throw new AssessmentRecordingWindowClosedError();
  if (followUp.consentedAt === null) {
    throw new AssessmentRecordingConsentRequiredError();
  }

  const summary = toAssessmentFollowUpSummary({
    followUp,
    questions: locked.followUpQuestions ?? [],
  });
  const closesAt =
    summary.status === AssessmentFollowUpStatus.Pending
      ? summary.dueAt
      : summary.expiresAt;
  if (
    (summary.status !== AssessmentFollowUpStatus.Pending &&
      summary.status !== AssessmentFollowUpStatus.InProgress) ||
    isDeadlinePassed({ deadline: closesAt, now })
  ) {
    throw new AssessmentRecordingWindowClosedError();
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A take still live here was orphaned by a reload or a crashed tab, so it is
// ended where its last segment stopped before the new one starts. The assessment
// lock serialises two tabs racing to begin.
/** Start a new take of one kind while its work session or follow-up records. */
export async function beginRecording({
  userId,
  assessmentId,
  kind,
  now,
  database = db,
}: BeginRecordingInput): Promise<BegunAssessmentRecording> {
  return database.transaction(async (transaction) => {
    const locked = await lockAssessmentForCandidate({
      userId,
      assessmentId,
      database: transaction,
    });
    if (!locked) throw new AssessmentNotFoundError();
    if (kind === AssessmentRecordingKind.WorkSession) {
      assertWorkSessionRecordable({ locked, now, database: transaction });
    } else {
      await assertFollowUpRecordable({ locked, now, database: transaction });
    }

    const sameKind = and(
      eq(assessmentRecording.assessmentId, assessmentId),
      eq(assessmentRecording.kind, kind),
    );

    const [takes] = await transaction
      .select({ total: count() })
      .from(assessmentRecording)
      .where(sameKind);
    if ((takes?.total ?? 0) >= ASSESSMENT_RECORDING_MAX_TAKES) {
      throw new AssessmentRecordingTakeLimitError();
    }

    const orphan = await findLiveRecording({
      assessmentId,
      kind,
      database: transaction,
    });

    if (orphan) {
      const [lastSegment] = await transaction
        .select({ endedAt: assessmentRecordingSegment.endedAt })
        .from(assessmentRecordingSegment)
        .where(eq(assessmentRecordingSegment.recordingId, orphan.id))
        .orderBy(desc(assessmentRecordingSegment.endedAt))
        .limit(1);

      await transaction
        .update(assessmentRecording)
        .set({
          status: AssessmentRecordingStatus.Ended,
          endedAt: lastSegment?.endedAt ?? orphan.startedAt,
          endReason: AssessmentRecordingEndReason.PageClosed,
        })
        .where(eq(assessmentRecording.id, orphan.id));
    }

    const [created] = await transaction
      .insert(assessmentRecording)
      .values({ assessmentId, kind, startedAt: now })
      .returning({
        recordingId: assessmentRecording.id,
        startedAt: assessmentRecording.startedAt,
      });
    if (!created) throw new AssessmentNotFoundError();
    return created;
  });
}
