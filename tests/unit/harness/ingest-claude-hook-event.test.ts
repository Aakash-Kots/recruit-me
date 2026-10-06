import { beforeEach, describe, expect, test, vi } from "vitest";
import { WORKBENCH_DEFAULT_SESSION_TITLE } from "@/lib/constants/workbench";
import { AssessmentActivitySignalSource } from "@/lib/enums/assessment-activity";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import { AgentProviderKind, AgentSessionStatus } from "@/lib/enums/workbench";
import type { ClaudeHookEvent } from "@/lib/schemas";
import type { DbOrTransaction } from "@/server/db/client";
import type { AssessmentAgentSession } from "@/server/db/types";
import {
  createRecordingDatabase,
  echoInsertedRows,
  RecordedOperation,
  type RecordedQuery,
  type RecordingDatabase,
} from "../_recording-database";
import {
  permissionRequestFixture,
  sessionEndFixture,
  stopFixture,
  userPromptSubmitFixture,
} from "./claude-hook-fixtures";

const { transactionMock, publishSignalMock } = vi.hoisted(() => ({
  transactionMock: vi.fn(),
  publishSignalMock: vi.fn(() => Promise.resolve()),
}));

vi.mock("@/server/db/client", () => ({
  db: { transaction: transactionMock },
  dbRead: {},
}));
vi.mock("@/server/services/workbench/send-activity-metrics-rollup", () => ({
  sendActivityMetricsRollup: vi.fn(() => Promise.resolve()),
}));
vi.mock("@/server/assessment-activity-bus", () => ({
  publishAssessmentActivitySignal: publishSignalMock,
}));

const { ingestClaudeHookEvent } = await import(
  "@/server/services/harness/ingest-claude-hook-event"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type HookBudgetCase = {
  name: string;
  event: ClaudeHookEvent;
  queryCount: number;
};

type RespondInput = {
  /** Whether the session-event insert conflicts, as a redelivered hook's does. */
  isRedelivery: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const AGENT_SESSION_ID = "ags_1";
const WORKTREE_ID = "wt_1";
const RECEIVED_AT = new Date("2026-09-26T10:00:00.000Z");
const ACCEPTED_AT = new Date("2026-09-26T09:00:00.000Z");

// An existing, open, top-level session whose settings the fixtures don't change.
const OPEN_SESSION: AssessmentAgentSession = {
  id: AGENT_SESSION_ID,
  assessmentId: ASSESSMENT_ID,
  worktreeId: WORKTREE_ID,
  provider: AgentProviderKind.ClaudeCode,
  providerSessionId: userPromptSubmitFixture.session_id,
  agentId: null,
  agentType: null,
  parentAgentSessionId: null,
  parentToolUseId: null,
  model: null,
  permissionMode: permissionRequestFixture.permission_mode ?? null,
  effortLevel: null,
  title: WORKBENCH_DEFAULT_SESSION_TITLE,
  status: AgentSessionStatus.Idle,
  turnCount: 1,
  inputTokens: 0,
  outputTokens: 0,
  reportedCostNanoUsd: 0,
  cacheReadTokens: null,
  cacheCreationTokens: null,
  totalDurationMs: null,
  lastMessageAt: null,
  closedAt: null,
  createdAt: ACCEPTED_AT,
  updatedAt: ACCEPTED_AT,
};

// One row that satisfies every session-event read the ingest makes: the Stop's
// prompt lookup and tool count.
const SESSION_EVENT_ROW = {
  id: "evt_prompt",
  agentSessionId: AGENT_SESSION_ID,
  payload: { charCount: 10, wordCount: 2 },
  occurredAt: ACCEPTED_AT,
  isPrompt: true,
  value: 1,
};

const PRIOR_MAX_ORDINAL = 4;

const BASH_TOOL_INPUT = { command: "bun test" };

// A PostToolUse on a non-edit tool, so the edit ledger records nothing.
const postToolUseBashFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PostToolUse,
  session_id: userPromptSubmitFixture.session_id,
  cwd: userPromptSubmitFixture.cwd,
  prompt_id: userPromptSubmitFixture.prompt_id,
  tool_name: "Bash",
  tool_use_id: "toolu_01BASH",
  tool_input: BASH_TOOL_INPUT,
  tool_output: "3 tests passed",
};

// A PreToolUse on a non-edit tool in the session's current mode, so neither the
// edit ledger nor the session settings take a write.
const preToolUseBashFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PreToolUse,
  session_id: userPromptSubmitFixture.session_id,
  cwd: userPromptSubmitFixture.cwd,
  prompt_id: userPromptSubmitFixture.prompt_id,
  permission_mode: permissionRequestFixture.permission_mode,
  tool_name: "Bash",
  tool_use_id: "toolu_01BASH",
  tool_input: BASH_TOOL_INPUT,
};

// Each hook's round trips on the hot path; a rise here is a regression.
const HOOK_BUDGETS: HookBudgetCase[] = [
  { name: "UserPromptSubmit", event: userPromptSubmitFixture, queryCount: 6 },
  { name: "Stop with a prompt_id", event: stopFixture, queryCount: 9 },
  { name: "SessionEnd", event: sessionEndFixture, queryCount: 5 },
  { name: "PermissionRequest", event: permissionRequestFixture, queryCount: 3 },
  { name: "PreToolUse", event: preToolUseBashFixture, queryCount: 2 },
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function respond({ isRedelivery }: RespondInput) {
  return (query: RecordedQuery): unknown[] => {
    if (query.operation === RecordedOperation.Insert) {
      return isRedelivery && query.table === "assessment_session_event"
        ? []
        : echoInsertedRows(query);
    }
    if (query.operation !== RecordedOperation.Select) return [];
    switch (query.table) {
      case "assessment_agent_session":
        return [OPEN_SESSION];
      case "assessment_agent_message":
        return [{ value: PRIOR_MAX_ORDINAL }];
      case "assessment_session_event":
        return [SESSION_EVENT_ROW];
      default:
        return [];
    }
  };
}

async function ingest(
  event: ClaudeHookEvent,
  input: RespondInput = { isRedelivery: false },
): Promise<RecordedQuery[]> {
  const recording: RecordingDatabase = createRecordingDatabase(respond(input));
  transactionMock.mockImplementation(
    (run: (tx: DbOrTransaction) => Promise<unknown>) => run(recording.database),
  );
  await ingestClaudeHookEvent({
    assessmentId: ASSESSMENT_ID,
    event,
    receivedAt: RECEIVED_AT,
    provider: AgentProviderKind.ClaudeCode,
    disclosureVersion: AssessmentDisclosureVersion.V6,
    acceptedAt: ACCEPTED_AT,
  });
  return recording.queries();
}

function readsTable(queries: RecordedQuery[], table: string): boolean {
  return queries.some(
    (query) =>
      query.operation === RecordedOperation.Select && query.table === table,
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("ingestClaudeHookEvent round-trip budget", () => {
  beforeEach(() => {
    transactionMock.mockReset();
  });

  test.each(HOOK_BUDGETS)(
    "$name makes $queryCount round trips",
    async ({ event, queryCount }) => {
      const queries = await ingest(event);

      expect(queries).toHaveLength(queryCount);
      expect(readsTable(queries, "assessment")).toBe(false);
    },
  );

  test("a non-edit PostToolUse makes 6 round trips", async () => {
    expect(await ingest(postToolUseBashFixture)).toHaveLength(6);
  });

  test("a redelivered prompt writes no transcript", async () => {
    const queries = await ingest(userPromptSubmitFixture, {
      isRedelivery: true,
    });

    expect(queries.map((query) => query.table)).not.toContain(
      "assessment_agent_message",
    );
    expect(queries).toHaveLength(3);
  });
});

describe("ingestClaudeHookEvent activity signal", () => {
  beforeEach(() => {
    transactionMock.mockReset();
    publishSignalMock.mockClear();
  });

  test("an accepted hook announces a harness change", async () => {
    await ingest(userPromptSubmitFixture);

    expect(publishSignalMock).toHaveBeenCalledExactlyOnceWith({
      assessmentId: ASSESSMENT_ID,
      source: AssessmentActivitySignalSource.Harness,
    });
  });

  test("a redelivered hook announces nothing", async () => {
    await ingest(userPromptSubmitFixture, { isRedelivery: true });

    expect(publishSignalMock).not.toHaveBeenCalled();
  });
});
