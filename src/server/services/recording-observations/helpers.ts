import { and, asc, desc, eq, inArray, lt } from "drizzle-orm";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import {
  RECORDING_OBSERVATION_CONTEXT_EVENT_KINDS,
  RECORDING_OBSERVATION_MAX_WINDOWS,
} from "@/lib/constants/recording-observations";
import {
  AssessmentRecordingKind,
  AssessmentRecordingSegmentStatus,
} from "@/lib/enums/assessment-recordings";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { CodeEditOrigin } from "@/lib/enums/harness";
import {
  ObservationVisibility,
  RecordingObservationScope,
} from "@/lib/enums/recording-observations";
import { toAssessmentRecordingStream } from "@/lib/helpers/assessment-recordings/to-assessment-recording-enums";
import { toCodeEditStatus } from "@/lib/helpers/harness/to-code-edit-status";
import { buildDecisionPoints } from "@/lib/helpers/recording-observations/build-decision-points";
import { buildRecordingObservationWindows } from "@/lib/helpers/recording-observations/build-recording-observation-windows";
import { selectRecordingObservationWindows } from "@/lib/helpers/recording-observations/select-recording-observation-windows";
import type {
  RecordingObservationBrief,
  RecordingObservationPlan,
  RecordingObservationTelemetry,
  StoredRecordingObservations,
} from "@/lib/types/recording-observations";
import type { ReasoningSliceEvent } from "@/lib/types/workbench";
import type { DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentAgentSession,
  assessmentCodeEdit,
  assessmentEvalRun,
  assessmentRecordingObservation,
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

type LoadRecordingObservationBriefInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

type LoadStoredRecordingObservationsInput = {
  assessmentId: string;
  /** The run to read; the assessment's latest observed-workflow run when omitted. */
  runId?: string;
  database: DbOrTransaction;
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

/** The assessment's brief, as observation and the observed-workflow judge read it. */
export async function loadRecordingObservationBrief({
  assessmentId,
  database,
}: LoadRecordingObservationBriefInput): Promise<RecordingObservationBrief> {
  const [brief] = await database
    .select({ title: roleAssessment.title, body: roleAssessment.body })
    .from(assessment)
    .innerJoin(roleAssessment, eq(roleAssessment.id, assessment.roleAssessmentId))
    .where(eq(assessment.id, assessmentId))
    .limit(1);
  if (brief === undefined) throw new AssessmentNotFoundError();
  return brief;
}

/** Everything a work-session recording's observation reads, recorded before the watermark. */
async function loadRecordingObservationTelemetry({
  assessmentId,
  recordedBefore,
  database,
}: LoadRecordingObservationPlanInput): Promise<RecordingObservationTelemetry> {
  const [brief, recording, events, agentSessions, codeEdits, commits] =
    await Promise.all([
      loadRecordingObservationBrief({ assessmentId, database }),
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

// Joined on the run's own attempt, so rows a superseded attempt left behind are never read.
// Unreadable windows are counted but never returned: nothing reads or cites them.
/** An observed-workflow run's current-attempt readable window observations, in window order, and its timeline. */
export async function loadStoredRecordingObservations({
  assessmentId,
  runId,
  database,
}: LoadStoredRecordingObservationsInput): Promise<StoredRecordingObservations> {
  const [run] = await database
    .select({ id: assessmentEvalRun.id, attempt: assessmentEvalRun.attempt })
    .from(assessmentEvalRun)
    .where(
      and(
        eq(assessmentEvalRun.assessmentId, assessmentId),
        eq(assessmentEvalRun.eval, AssessmentEval.ObservedWorkflow),
        runId === undefined ? undefined : eq(assessmentEvalRun.id, runId),
      ),
    )
    .orderBy(desc(assessmentEvalRun.createdAt))
    .limit(1);
  if (run === undefined) return { windows: [], storedWindowCount: 0, timeline: null };

  const rows = await database
    .select({
      scope: assessmentRecordingObservation.scope,
      observation: assessmentRecordingObservation.observation,
    })
    .from(assessmentRecordingObservation)
    .where(
      and(
        eq(assessmentRecordingObservation.runId, run.id),
        eq(assessmentRecordingObservation.attempt, run.attempt),
      ),
    )
    .orderBy(asc(assessmentRecordingObservation.windowOrdinal));

  const windows = rows.flatMap(({ scope, observation }) =>
    scope === RecordingObservationScope.Window && "windowKey" in observation
      ? [observation]
      : [],
  );
  return {
    windows: windows.filter(
      (observation) => observation.visibility !== ObservationVisibility.Unreadable,
    ),
    storedWindowCount: windows.length,
    timeline:
      rows.flatMap(({ scope, observation }) =>
        scope === RecordingObservationScope.Timeline && "phases" in observation
          ? [observation]
          : [],
      )[0] ?? null,
  };
}
