import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import {
  AssessmentRecordingEndReason,
  AssessmentRecordingKind,
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import { CaptureScopeKind } from "@/lib/enums/capture";
import { CodeEditOrigin, CodeEditStatus } from "@/lib/enums/harness";
import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { AssessmentRecordingUploadWindowOpenError } from "@/lib/errors/assessment-recordings";
import { countUnrecordedAgentActivity } from "@/lib/helpers/assessment-recordings/count-unrecorded-agent-activity";
import { isRecordingUploadWindowOpen } from "@/lib/helpers/assessment-recordings/is-recording-upload-window-open";
import { listRecordingGaps } from "@/lib/helpers/assessment-recordings/list-recording-gaps";
import { resolveRecordingClockWindow } from "@/lib/helpers/assessment-recordings/resolve-recording-clock-window";
import { resolveRecordingCoverage } from "@/lib/helpers/assessment-recordings/resolve-recording-coverage";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import type {
  FinalizedAssessmentRecording,
  RecordingSpan,
  StampedRecordingGap,
} from "@/lib/types/assessment-recordings";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentCodeEdit,
  assessmentRecording,
  assessmentRecordingCoverage,
  assessmentRecordingSegment,
  assessmentSessionEvent,
} from "@/server/db/schema";
import {
  closeLiveRecording,
  findRecordingCoverageStamp,
  toRecordingPlaybackTake,
} from "@/server/services/assessment-recordings/helpers";
import { findAssessmentById } from "@/server/services/assessments/helpers";
import { sendAttemptCaptureScopeAppended } from "@/server/services/capture/send-attempt-capture-scope-appended";
import { removeObjects } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FinalizeAssessmentRecordingInput = {
  assessmentId: string;
  now: Date;
  database?: DbOrTransaction;
};

type LoadAgentActivityTimesInput = {
  assessmentId: string;
  clockWindow: RecordingSpan;
  database: DbOrTransaction;
};

type AgentActivityTimes = {
  promptTimes: Date[];
  editTimes: Date[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOTHING_FINALIZED: FinalizedAssessmentRecording = {
  closedTakeCount: 0,
  droppedSegmentCount: 0,
  coverageRatio: 0,
};

const LANDED_AGENT_EDIT_ORIGINS = [
  CodeEditOrigin.AgentTool,
  CodeEditOrigin.AgentShell,
];

const LANDED_AGENT_EDIT_STATUSES = [
  CodeEditStatus.Applied,
  CodeEditStatus.Modified,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Finalize runs before late telemetry stops being accepted, so a hook that
// arrives after it goes uncounted; live http hooks land long before then.
/** When the candidate sent each prompt and each agent edit landed, inside the clock. */
async function loadAgentActivityTimes({
  assessmentId,
  clockWindow,
  database,
}: LoadAgentActivityTimesInput): Promise<AgentActivityTimes> {
  const [prompts, edits] = await Promise.all([
    database
      .select({ at: assessmentSessionEvent.occurredAt })
      .from(assessmentSessionEvent)
      .where(
        and(
          eq(assessmentSessionEvent.assessmentId, assessmentId),
          eq(
            assessmentSessionEvent.kind,
            AssessmentSessionEventKind.PromptSubmitted,
          ),
          gte(assessmentSessionEvent.occurredAt, clockWindow.startedAt),
          lt(assessmentSessionEvent.occurredAt, clockWindow.endedAt),
        ),
      ),
    database
      .select({ at: assessmentCodeEdit.resolvedAt })
      .from(assessmentCodeEdit)
      .where(
        and(
          eq(assessmentCodeEdit.assessmentId, assessmentId),
          inArray(assessmentCodeEdit.origin, LANDED_AGENT_EDIT_ORIGINS),
          inArray(assessmentCodeEdit.status, LANDED_AGENT_EDIT_STATUSES),
          gte(assessmentCodeEdit.resolvedAt, clockWindow.startedAt),
          lt(assessmentCodeEdit.resolvedAt, clockWindow.endedAt),
        ),
      ),
  ]);
  return {
    promptTimes: prompts.map((prompt) => prompt.at),
    editTimes: edits.flatMap((edit) => (edit.at === null ? [] : [edit.at])),
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every step is safe to repeat, so a retried run picks up where one died rather
// than holding a transaction open across storage calls. Pending objects go
// before their rows, so a failed removal leaves the row to find next time. Once
// retention has deleted the footage the stamp is all that is left, so it stays.
/** Close a closed upload window's live takes, drop its unfinished uploads, and stamp its coverage. */
export async function finalizeAssessmentRecording({
  assessmentId,
  now,
  database = db,
}: FinalizeAssessmentRecordingInput): Promise<FinalizedAssessmentRecording> {
  const kind = AssessmentRecordingKind.WorkSession;
  const row = await findAssessmentById({ assessmentId, database });
  if (!row) throw new AssessmentNotFoundError();
  if (
    isRecordingUploadWindowOpen({
      kind,
      assessmentStatus: toAssessmentStatus(row.status),
      submittedAt: row.submittedAt,
      now,
    })
  ) {
    throw new AssessmentRecordingUploadWindowOpenError();
  }

  const existingStamp = await findRecordingCoverageStamp({
    assessmentId,
    kind,
    database,
  });
  if (existingStamp?.footageDeletedAt) {
    return { ...NOTHING_FINALIZED, coverageRatio: existingStamp.coverageRatio };
  }

  const sameKind = and(
    eq(assessmentRecording.assessmentId, assessmentId),
    eq(assessmentRecording.kind, kind),
  );
  const takes = await database
    .select()
    .from(assessmentRecording)
    .where(sameKind)
    .orderBy(asc(assessmentRecording.startedAt));
  if (takes.length === 0) return NOTHING_FINALIZED;

  const closedTakes = await Promise.all(
    takes.map((take) =>
      take.status === AssessmentRecordingStatus.Recording
        ? closeLiveRecording({
            recording: take,
            endReason: AssessmentRecordingEndReason.UploadWindowClosed,
            database,
          })
        : take,
    ),
  );

  const takeIds = takes.map((take) => take.id);
  const pendingSegments = await database
    .select({
      id: assessmentRecordingSegment.id,
      storageKey: assessmentRecordingSegment.storageKey,
    })
    .from(assessmentRecordingSegment)
    .where(
      and(
        inArray(assessmentRecordingSegment.recordingId, takeIds),
        eq(
          assessmentRecordingSegment.status,
          AssessmentRecordingSegmentStatus.Pending,
        ),
      ),
    );
  if (pendingSegments.length > 0) {
    await removeObjects(pendingSegments.map((segment) => segment.storageKey));
    await database.delete(assessmentRecordingSegment).where(
      inArray(
        assessmentRecordingSegment.id,
        pendingSegments.map((segment) => segment.id),
      ),
    );
  }

  const screenSegments = await database
    .select({
      startedAt: assessmentRecordingSegment.startedAt,
      endedAt: assessmentRecordingSegment.endedAt,
    })
    .from(assessmentRecordingSegment)
    .where(
      and(
        inArray(assessmentRecordingSegment.recordingId, takeIds),
        eq(assessmentRecordingSegment.stream, AssessmentRecordingStream.Screen),
        eq(
          assessmentRecordingSegment.status,
          AssessmentRecordingSegmentStatus.Uploaded,
        ),
      ),
    );

  const clockWindow = resolveRecordingClockWindow({
    startedAt: row.startedAt,
    submittedAt: row.submittedAt,
    dueAt: row.dueAt,
    now,
  });
  const coverage = resolveRecordingCoverage({
    clockWindow,
    spans: screenSegments,
  });
  const gaps: StampedRecordingGap[] = listRecordingGaps({
    gaps: coverage.gaps,
    takes: closedTakes.map(toRecordingPlaybackTake),
    clockWindow,
    isUploadWindowOpen: false,
  }).map((gap) => ({
    startedAt: gap.startedAt.toISOString(),
    endedAt: gap.endedAt.toISOString(),
    reason: gap.reason,
  }));

  const unrecorded = countUnrecordedAgentActivity({
    gaps: coverage.gaps,
    ...(await loadAgentActivityTimes({ assessmentId, clockWindow, database })),
  });

  const stamp = {
    windowStartedAt: clockWindow.startedAt,
    windowEndedAt: clockWindow.endedAt,
    coveredMs: coverage.coveredMs,
    coverageRatio: coverage.coverageRatio,
    gaps,
    unrecordedPromptCount: unrecorded.promptCount,
    unrecordedEditCount: unrecorded.editCount,
    finalizedAt: now,
  };
  await database
    .insert(assessmentRecordingCoverage)
    .values({ assessmentId, kind, ...stamp })
    .onConflictDoUpdate({
      target: [
        assessmentRecordingCoverage.assessmentId,
        assessmentRecordingCoverage.kind,
      ],
      set: stamp,
    });
  await sendAttemptCaptureScopeAppended({
    assessmentId,
    scopeKind: CaptureScopeKind.Assessment,
    database,
  });

  return {
    closedTakeCount: takes.filter(
      (take) => take.status === AssessmentRecordingStatus.Recording,
    ).length,
    droppedSegmentCount: pendingSegments.length,
    coverageRatio: coverage.coverageRatio,
  };
}
