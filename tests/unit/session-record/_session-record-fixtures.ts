import {
  AssessmentRecordingEndReason,
  AssessmentRecordingStatus,
  AssessmentRecordingStream,
  RecordingGapReason,
} from "@/lib/enums/assessment-recordings";
import { AssessmentEvalMilestone } from "@/lib/enums/assessment-evals";
import {
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentKind,
} from "@/lib/enums/assessments";
import { CaptureCapability, CaptureSource } from "@/lib/enums/capture";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { projectScope } from "@/lib/helpers/capture-projector/project-scope";
import type { CaptureRowSet, MediaCoverageRow } from "@/lib/types/capture";
import type {
  SessionRecordDigestEvent,
  SessionRecordInputs,
} from "@/lib/types/session-record";
import {
  atOffset,
  TEST_SCOPE_ID,
  toProjectScopeInput,
} from "../capture-projector/_capture-fixtures";
import {
  FEATURE_EXTENSION,
  FEATURE_HOOKS,
  FEATURE_SNAPSHOTS,
} from "../capture-features/_feature-scenario";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A row any record part holds: only its id matters to an order-free comparison. */
type IdentifiedRow = {
  id: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The stream every fixture event belongs to. */
export const TEST_STREAM_ID = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

const SCENARIO_ENDED_MS = 60_000;

// Two stretches of screen, one gap between them, out of start order on purpose.
const MEDIA_COVERAGE: readonly MediaCoverageRow[] = [
  {
    id: "coverage-b",
    scopeId: TEST_SCOPE_ID,
    projectorVersion: 1,
    recordingId: "recording-1",
    stream: AssessmentRecordingStream.Screen,
    covered: false,
    gapReason: RecordingGapReason.ShareStopped,
    startedAt: atOffset(20_000),
    endedAt: atOffset(30_000),
  },
  {
    id: "coverage-a",
    scopeId: TEST_SCOPE_ID,
    projectorVersion: 1,
    recordingId: "recording-1",
    stream: AssessmentRecordingStream.Screen,
    covered: true,
    gapReason: null,
    startedAt: atOffset(0),
    endedAt: atOffset(20_000),
  },
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A digest event of the fixture stream at an ingest ordinal. */
export function toDigestEvent(
  ingestOrdinal: number,
  overrides: Partial<SessionRecordDigestEvent> = {},
): SessionRecordDigestEvent {
  return {
    id: `event-${ingestOrdinal}`,
    streamId: TEST_STREAM_ID,
    ingestOrdinal,
    bodyRefs: {},
    files: [],
    ...overrides,
  };
}

/** Rows sorted by id, so two parts compare whatever order they were frozen in. */
export function sortById<Row extends IdentifiedRow>(
  rows: readonly Row[],
): Row[] {
  return rows.toSorted((left, right) => left.id.localeCompare(right.id));
}

/** The feature scenario's projected rows, with a recording, as one record's load inputs. */
export async function toSessionRecordInputs(): Promise<SessionRecordInputs> {
  const projected = await projectScope(
    await toProjectScopeInput({
      hooks: FEATURE_HOOKS,
      snapshots: FEATURE_SNAPSHOTS,
      extension: FEATURE_EXTENSION,
      endedAtMs: SCENARIO_ENDED_MS,
    }),
  );
  const rows: CaptureRowSet = {
    ...projected.rows,
    // Reversed, so a freeze that kept load order would be caught.
    turns: projected.rows.turns.toReversed(),
    mediaCoverage: [...MEDIA_COVERAGE],
  };
  return {
    meta: {
      scopeId: TEST_SCOPE_ID,
      assessmentId: "1f2e3d4c-5b6a-4978-8a6b-5c4d3e2f1a0b",
      headSha: "d".repeat(40),
      kind: AssessmentKind.Code,
      environment: AssessmentEnvironment.OwnHarness,
      format: AssessmentFormat.Timed,
      startedAt: atOffset(0),
      endedAt: atOffset(SCENARIO_ENDED_MS),
      dueAt: atOffset(SCENARIO_ENDED_MS * 2),
      submittedAt: atOffset(SCENARIO_ENDED_MS),
      cutoffAt: atOffset(SCENARIO_ENDED_MS + 1_000),
      disclosureVersion: 10,
      recordVersion: 1,
      projectorVersion: 1,
      milestones: [
        { milestone: AssessmentEvalMilestone.Started, at: atOffset(0) },
        {
          milestone: AssessmentEvalMilestone.Submitted,
          at: atOffset(SCENARIO_ENDED_MS),
        },
      ],
    },
    streams: [
      {
        id: TEST_STREAM_ID,
        source: CaptureSource.AgentHooks,
        provider: AgentProviderKind.ClaudeCode,
        sourceKey: "session-1",
        capabilities: [CaptureCapability.Prompts, CaptureCapability.Edits],
        eventCount: 3,
        projectedEventCount: 2,
      },
    ],
    events: [toDigestEvent(1), toDigestEvent(2), toDigestEvent(3)],
    rows,
    recordingSegments: { projected: 2, live: 2 },
    commits: { projected: 0, live: 0 },
    recording: {
      required: true,
      stamp: { isStamped: true, settleReason: null },
      takes: [
        {
          id: "recording-1",
          status: AssessmentRecordingStatus.Ended,
          startedAt: atOffset(0),
          endedAt: atOffset(SCENARIO_ENDED_MS),
          endReason: AssessmentRecordingEndReason.Completed,
        },
      ],
    },
  };
}
