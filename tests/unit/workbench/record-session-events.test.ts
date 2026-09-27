import { describe, expect, test, vi } from "vitest";
import { WORKBENCH_TELEMETRY_LATE_GRACE_MS } from "@/lib/constants/workbench";
import {
  AssessmentEnvironment,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  AssessmentSessionEventKind,
  SessionEventSource,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import type { SessionEventInput } from "@/lib/schemas";
import type { SessionEventEmitter } from "@/lib/types/workbench";
import {
  createRecordingDatabase,
  echoInsertedRows,
  RecordedOperation,
  type RecordedQuery,
  toWhereParams,
} from "../_recording-database";

const { findAssessmentForCandidateMock } = vi.hoisted(() => ({
  findAssessmentForCandidateMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/assessments/helpers", () => ({
  findAssessmentForCandidate: findAssessmentForCandidateMock,
}));

const { recordSessionEvents } = await import(
  "@/server/services/workbench/record-session-events"
);

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const AGENT_SESSION_ID = "ags_1";
const FOREIGN_AGENT_SESSION_ID = "ags_foreign";
const WORKTREE_ID = "wt_1";
const RECEIVED_AT = new Date("2026-09-26T10:00:00.000Z");
const ACCEPTED_AT = new Date("2026-09-26T09:00:00.000Z");

const HARNESS_EMITTER: SessionEventEmitter = {
  source: SessionEventSource.Harness,
  assessmentId: ASSESSMENT_ID,
  acceptedAt: ACCEPTED_AT,
};

const RESOLVED_REFS = {
  agentSessionIds: new Set([AGENT_SESSION_ID]),
  worktreeIds: new Set([WORKTREE_ID]),
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function permissionEventOf(agentSessionId: string): SessionEventInput {
  return {
    kind: AssessmentSessionEventKind.AgentPermissionRequested,
    clientEventId: crypto.randomUUID(),
    occurredAt: RECEIVED_AT.toISOString(),
    worktreeId: WORKTREE_ID,
    agentSessionId,
    payload: { toolName: "Bash", toolKind: WorkbenchToolKind.Bash },
  };
}

// Knows no agent session, so any id the service looks up comes back foreign.
function respondWithNoSessions(query: RecordedQuery): unknown[] {
  return query.operation === RecordedOperation.Insert
    ? echoInsertedRows(query)
    : [];
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("recordSessionEvents", () => {
  test("a harness emitter with every id resolved runs only the insert", async () => {
    const recording = createRecordingDatabase(respondWithNoSessions);

    const result = await recordSessionEvents({
      emitter: HARNESS_EMITTER,
      events: [permissionEventOf(AGENT_SESSION_ID)],
      sentAt: RECEIVED_AT,
      receivedAt: RECEIVED_AT,
      preRejectedCount: 0,
      resolvedRefs: RESOLVED_REFS,
      database: recording.database,
    });

    expect(result).toEqual({ acceptedCount: 1, duplicateCount: 0, rejectedCount: 0 });
    expect(
      recording.queries().map((query) => [query.operation, query.table]),
    ).toEqual([[RecordedOperation.Insert, "assessment_session_event"]]);
  });

  test("an unresolved session id is looked up alone and dropped when foreign", async () => {
    const recording = createRecordingDatabase(respondWithNoSessions);

    const result = await recordSessionEvents({
      emitter: HARNESS_EMITTER,
      events: [
        permissionEventOf(AGENT_SESSION_ID),
        permissionEventOf(FOREIGN_AGENT_SESSION_ID),
      ],
      sentAt: RECEIVED_AT,
      receivedAt: RECEIVED_AT,
      preRejectedCount: 0,
      resolvedRefs: RESOLVED_REFS,
      database: recording.database,
    });

    const [lookup, insert] = recording.queries();
    expect(result).toEqual({ acceptedCount: 1, duplicateCount: 0, rejectedCount: 1 });
    expect(lookup?.table).toBe("assessment_agent_session");
    expect(toWhereParams(lookup!)).toEqual([
      ASSESSMENT_ID,
      FOREIGN_AGENT_SESSION_ID,
    ]);
    expect(insert?.values.map((row) => row.agentSessionId)).toEqual([
      AGENT_SESSION_ID,
    ]);
  });

  test("a browser emitter on a local assessment still throws", async () => {
    findAssessmentForCandidateMock.mockResolvedValueOnce({
      id: ASSESSMENT_ID,
      environment: AssessmentEnvironment.Local,
    });
    const recording = createRecordingDatabase(respondWithNoSessions);

    await expect(
      recordSessionEvents({
        emitter: {
          source: SessionEventSource.Browser,
          userId: "user_1",
          assessmentId: ASSESSMENT_ID,
        },
        events: [permissionEventOf(AGENT_SESSION_ID)],
        sentAt: RECEIVED_AT,
        receivedAt: RECEIVED_AT,
        preRejectedCount: 0,
        database: recording.database,
      }),
    ).rejects.toBeInstanceOf(AssessmentNotFoundError);
  });

  test("a daemon emitter past the window still returns counts", async () => {
    const submittedAt = new Date(
      RECEIVED_AT.getTime() - WORKBENCH_TELEMETRY_LATE_GRACE_MS - 60_000,
    );
    const recording = createRecordingDatabase((query) =>
      query.table === "assessment"
        ? [
            {
              id: ASSESSMENT_ID,
              environment: AssessmentEnvironment.Workbench,
              status: AssessmentStatus.Submitted,
              submittedAt,
              closedAt: null,
              acceptedAt: ACCEPTED_AT,
            },
          ]
        : [],
    );

    const result = await recordSessionEvents({
      emitter: {
        source: SessionEventSource.Daemon,
        sandboxId: "sbx_1",
        assessmentId: ASSESSMENT_ID,
      },
      events: [permissionEventOf(AGENT_SESSION_ID)],
      sentAt: RECEIVED_AT,
      receivedAt: RECEIVED_AT,
      preRejectedCount: 2,
      database: recording.database,
    });

    expect(result).toEqual({ acceptedCount: 0, duplicateCount: 0, rejectedCount: 3 });
    expect(
      recording.queries().map((query) => [query.operation, query.table]),
    ).toEqual([[RecordedOperation.Select, "assessment"]]);
  });
});
