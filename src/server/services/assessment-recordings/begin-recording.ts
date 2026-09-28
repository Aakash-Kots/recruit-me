import { and, count, desc, eq } from "drizzle-orm";
import { ASSESSMENT_RECORDING_MAX_TAKES } from "@/lib/constants/assessment-recordings";
import {
  AssessmentRecordingEndReason,
  AssessmentRecordingKind,
  AssessmentRecordingStatus,
} from "@/lib/enums/assessment-recordings";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import {
  AssessmentRecordingConsentRequiredError,
  AssessmentRecordingKindUnsupportedError,
  AssessmentRecordingTakeLimitError,
  AssessmentRecordingWindowClosedError,
} from "@/lib/errors/assessment-recordings";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import type { BegunAssessmentRecording } from "@/lib/types/assessment-recordings";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentRecording,
  assessmentRecordingSegment,
} from "@/server/db/schema";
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
/* Service */
// /////////////////////////////////////////////

// A take still live here was orphaned by a reload or a crashed tab, so it is
// ended where its last segment stopped before the new one starts. The assessment
// lock serialises two tabs racing to begin. Only an attempt pinned to record,
// whose candidate consented at accept, may record its work session.
/** Start a new take of one kind on a ready or in-progress assessment. */
export async function beginRecording({
  userId,
  assessmentId,
  kind,
  now,
  database = db,
}: BeginRecordingInput): Promise<BegunAssessmentRecording> {
  if (kind !== AssessmentRecordingKind.WorkSession) {
    throw new AssessmentRecordingKindUnsupportedError();
  }

  return database.transaction(async (transaction) => {
    const locked = await lockAssessmentForCandidate({
      userId,
      assessmentId,
      database: transaction,
    });
    if (!locked) throw new AssessmentNotFoundError();
    if (!RECORDABLE_STATUSES.includes(toAssessmentStatus(locked.status))) {
      throw new AssessmentRecordingWindowClosedError();
    }
    if (!locked.screenRecordingRequired || locked.recordingConsentedAt === null) {
      throw new AssessmentRecordingConsentRequiredError();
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
