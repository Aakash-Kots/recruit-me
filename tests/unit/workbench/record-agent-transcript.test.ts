import { describe, expect, test, vi } from "vitest";
import { WORKBENCH_DEFAULT_SESSION_TITLE } from "@/lib/constants/workbench";
import {
  AgentMessageRole,
  AgentSessionStatus,
  AgentTranscriptEntryKind,
  AgentTurnOutcome,
} from "@/lib/enums/workbench";
import type { AgentTranscriptEntryInput } from "@/lib/schemas";
import type { TranscriptSessionState } from "@/lib/types/workbench";
import {
  createRecordingDatabase,
  echoInsertedRows,
  RecordedOperation,
  type RecordedQuery,
} from "../_recording-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

const { recordAgentTranscript } = await import(
  "@/server/services/workbench/record-agent-transcript"
);

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const AGENT_SESSION_ID = "ags_1";
const OCCURRED_AT = "2026-09-26T10:00:00.000Z";

const OPEN_STATE: TranscriptSessionState = {
  status: AgentSessionStatus.Running,
  title: WORKBENCH_DEFAULT_SESSION_TITLE,
  priorMaxOrdinal: 4,
};

// The newest stored row is a live assistant message, so a table read says Running.
const STORED_NEWEST_ROW = {
  payload: {
    kind: AgentTranscriptEntryKind.AssistantText,
    text: "working on it",
    isPartial: false,
  },
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function completedTurnAt(ordinal: number): AgentTranscriptEntryInput {
  return {
    agentSessionId: AGENT_SESSION_ID,
    ordinal,
    role: AgentMessageRole.Assistant,
    occurredAt: OCCURRED_AT,
    entry: {
      kind: AgentTranscriptEntryKind.TurnResult,
      outcome: AgentTurnOutcome.Completed,
      errorKind: null,
      durationMs: 1_000,
      msToFirstToken: null,
      inputTokens: 10,
      outputTokens: 20,
      reportedCostNanoUsd: null,
      toolUseCount: 0,
      providerSessionId: null,
    },
  };
}

function respond(query: RecordedQuery): unknown[] {
  if (query.operation === RecordedOperation.Insert) {
    return echoInsertedRows(query);
  }
  if (query.operation !== RecordedOperation.Select) return [];
  return query.table === "assessment_agent_session"
    ? [{ id: AGENT_SESSION_ID, status: AgentSessionStatus.Running, title: "Fix login" }]
    : [STORED_NEWEST_ROW];
}

function operationsOf(queries: RecordedQuery[]): [RecordedOperation, string | null][] {
  return queries.map((query) => [query.operation, query.table]);
}

function statusSetBy(queries: RecordedQuery[]): unknown {
  return queries.find((query) => query.operation === RecordedOperation.Update)?.set
    ?.status;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("recordAgentTranscript", () => {
  test("a known session appended above its max reads nothing and goes Idle", async () => {
    const recording = createRecordingDatabase(respond);

    await recordAgentTranscript({
      sandboxAssessmentId: ASSESSMENT_ID,
      entries: [completedTurnAt(5)],
      knownSessions: new Map([[AGENT_SESSION_ID, OPEN_STATE]]),
      database: recording.database,
    });

    expect(operationsOf(recording.queries())).toEqual([
      [RecordedOperation.Insert, "assessment_agent_message"],
      [RecordedOperation.Update, "assessment_agent_session"],
    ]);
    expect(statusSetBy(recording.queries())).toBe(AgentSessionStatus.Idle);
  });

  test("a session with no prior rows trusts its batch too", async () => {
    const recording = createRecordingDatabase(respond);

    await recordAgentTranscript({
      sandboxAssessmentId: ASSESSMENT_ID,
      entries: [completedTurnAt(0)],
      knownSessions: new Map([
        [AGENT_SESSION_ID, { ...OPEN_STATE, priorMaxOrdinal: null }],
      ]),
      database: recording.database,
    });

    expect(recording.queries()).toHaveLength(2);
    expect(statusSetBy(recording.queries())).toBe(AgentSessionStatus.Idle);
  });

  test("a batch at or below the prior max still reads the newest row", async () => {
    const recording = createRecordingDatabase(respond);

    await recordAgentTranscript({
      sandboxAssessmentId: ASSESSMENT_ID,
      entries: [completedTurnAt(OPEN_STATE.priorMaxOrdinal ?? 0)],
      knownSessions: new Map([[AGENT_SESSION_ID, OPEN_STATE]]),
      database: recording.database,
    });

    expect(operationsOf(recording.queries())).toEqual([
      [RecordedOperation.Insert, "assessment_agent_message"],
      [RecordedOperation.Select, "assessment_agent_message"],
      [RecordedOperation.Update, "assessment_agent_session"],
    ]);
    expect(statusSetBy(recording.queries())).toBe(AgentSessionStatus.Running);
  });

  test("a closed session's status is untouched", async () => {
    const recording = createRecordingDatabase(respond);

    await recordAgentTranscript({
      sandboxAssessmentId: ASSESSMENT_ID,
      entries: [completedTurnAt(5)],
      knownSessions: new Map([
        [AGENT_SESSION_ID, { ...OPEN_STATE, status: AgentSessionStatus.Closed }],
      ]),
      database: recording.database,
    });

    expect(statusSetBy(recording.queries())).toBeUndefined();
  });

  test("a session missing from the map falls back to the select", async () => {
    const recording = createRecordingDatabase(respond);

    await recordAgentTranscript({
      sandboxAssessmentId: ASSESSMENT_ID,
      entries: [completedTurnAt(5)],
      database: recording.database,
    });

    expect(operationsOf(recording.queries())).toEqual([
      [RecordedOperation.Select, "assessment_agent_session"],
      [RecordedOperation.Insert, "assessment_agent_message"],
      [RecordedOperation.Select, "assessment_agent_message"],
      [RecordedOperation.Update, "assessment_agent_session"],
    ]);
  });
});
