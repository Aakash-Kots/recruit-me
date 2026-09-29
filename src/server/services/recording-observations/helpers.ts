import { and, asc, eq, inArray, lt } from "drizzle-orm";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import {
  RECORDING_OBSERVATION_CONTEXT_EVENT_KINDS,
  RECORDING_OBSERVATION_MAX_WINDOWS,
} from "@/lib/constants/recording-observations";
import {
  AssessmentRecordingKind,
  AssessmentRecordingSegmentStatus,
} from "@/lib/enums/assessment-recordings";
import { CodeEditOrigin } from "@/lib/enums/harness";
import { toAssessmentRecordingStream } from "@/lib/helpers/assessment-recordings/to-assessment-recording-enums";
import { toCodeEditStatus } from "@/lib/helpers/harness/to-code-edit-status";
import { buildDecisionPoints } from "@/lib/helpers/recording-observations/build-decision-points";
import { buildRecordingObservationWindows } from "@/lib/helpers/recording-observations/build-recording-observation-windows";
import { selectRecordingObservationWindows } from "@/lib/helpers/recording-observations/select-recording-observation-windows";
import type {
  RecordingObservationPlan,
  RecordingObservationTelemetry,
} from "@/lib/types/recording-observations";
import type { ReasoningSliceEvent } from "@/lib/types/workbench";
import type { DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentAgentSession,
  assessmentCodeEdit,
  assessmentSessionEvent,
  roleAssessment,
} from "@/server/db/schema";
import { readCountedCommits } from "@/server/services/assessment-activity/helpers";
import { loadRecordingRows } from "@/server/services/assessment-recordings/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadRecordingObservationPlanInput = {
  assessmentId: string;
  /** Nothing recorded at or after this is read, so every step sees the same plan. */
  recordedBefore: Date;
  database: DbOrTransaction;
  /** Most segments per window; production's size unless calibration overrides it. */
  windowSegments?: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SESSION_EVENT_COLUMNS = {
  id: assessmentSessionEvent.id,
  kind: assessmentSessionEvent.kind,
  worktreeId: assessmentSessionEvent.worktreeId,
  agentSessionId: assessmentSessionEvent.agentSessionId,
  payload: assessmentSessionEvent.payload,
  occurredAt: assessmentSessionEvent.occurredAt,
  receivedAt: assessmentSessionEvent.receivedAt,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Everything a work-session recording's observation reads, recorded before the watermark. */
async function loadRecordingObservationTelemetry({
  assessmentId,
  recordedBefore,
  database,
}: LoadRecordingObservationPlanInput): Promise<RecordingObservationTelemetry> {
  const [[brief], recording, events, agentSessions, codeEdits, commits] =
    await Promise.all([
      database
        .select({ title: roleAssessment.title, body: roleAssessment.body })
        .from(assessment)
        .innerJoin(
          roleAssessment,
          eq(roleAssessment.id, assessment.roleAssessmentId),
        )
        .where(eq(assessment.id, assessmentId))
        .limit(1),
      loadRecordingRows({
        assessmentId,
        kind: AssessmentRecordingKind.WorkSession,
        database,
      }),
      database
        .select(SESSION_EVENT_COLUMNS)
        .from(assessmentSessionEvent)
        .where(
          and(
            eq(assessmentSessionEvent.assessmentId, assessmentId),
            inArray(assessmentSessionEvent.kind, [
              ...RECORDING_OBSERVATION_CONTEXT_EVENT_KINDS,
            ]),
            lt(assessmentSessionEvent.receivedAt, recordedBefore),
          ),
        )
        .orderBy(
          asc(assessmentSessionEvent.occurredAt),
          asc(assessmentSessionEvent.id),
        ),
      database
        .select({
          id: assessmentAgentSession.id,
          parentAgentSessionId: assessmentAgentSession.parentAgentSessionId,
        })
        .from(assessmentAgentSession)
        .where(eq(assessmentAgentSession.assessmentId, assessmentId)),
      database
        .select({
          id: assessmentCodeEdit.id,
          agentSessionId: assessmentCodeEdit.agentSessionId,
          toolName: assessmentCodeEdit.toolName,
          path: assessmentCodeEdit.path,
          status: assessmentCodeEdit.status,
          proposedAt: assessmentCodeEdit.proposedAt,
          resolvedAt: assessmentCodeEdit.resolvedAt,
        })
        .from(assessmentCodeEdit)
        .where(
          and(
            eq(assessmentCodeEdit.assessmentId, assessmentId),
            eq(assessmentCodeEdit.origin, CodeEditOrigin.AgentTool),
            lt(assessmentCodeEdit.createdAt, recordedBefore),
          ),
        )
        .orderBy(asc(assessmentCodeEdit.createdAt)),
      readCountedCommits({ assessmentId, database }),
    ]);
  if (brief === undefined) throw new AssessmentNotFoundError();

  return {
    brief,
    segments: recording.segments.map((segment) => ({
      id: segment.id,
      recordingId: segment.recordingId,
      stream: toAssessmentRecordingStream(segment.stream),
      // loadRecordingRows reads uploaded segments only.
      status: AssessmentRecordingSegmentStatus.Uploaded,
      storageKey: segment.storageKey,
      mimeType: segment.mimeType,
      startedAt: segment.startedAt,
      endedAt: segment.endedAt,
    })),
    // The payload column is the whole union; the kind filter above narrows it.
    events: events as unknown as ReasoningSliceEvent[],
    agentSessions,
    codeEdits: codeEdits.map((edit) => ({
      ...edit,
      status: toCodeEditStatus(edit.status),
    })),
    commits,
  };
}

// Keys are numbered before the cap and everything is rebuilt from the same
// watermark, so a window listed in one Inngest step resolves the same in the next.
/** A work-session recording's windows under the cap, their decision points and the telemetry behind them. */
export async function loadRecordingObservationPlan(
  input: LoadRecordingObservationPlanInput,
): Promise<RecordingObservationPlan> {
  const telemetry = await loadRecordingObservationTelemetry(input);
  const windows = buildRecordingObservationWindows({
    segments: telemetry.segments,
    windowSegments: input.windowSegments,
  });
  const decisionPoints = buildDecisionPoints({
    windows,
    events: telemetry.events,
    codeEdits: telemetry.codeEdits,
    agentSessions: telemetry.agentSessions,
  });
  const selection = selectRecordingObservationWindows({
    windows,
    decisionPoints,
    maxWindows: RECORDING_OBSERVATION_MAX_WINDOWS,
  });

  return {
    telemetry,
    windows: selection.windows,
    decisionPoints: decisionPoints.filter((point) =>
      selection.windows.some((window) => window.key === point.windowKey),
    ),
    omittedWindowCount: selection.omittedWindowCount,
  };
}
