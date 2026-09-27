import { describe, expect, test } from "vitest";
import { ClaudePermissionMode } from "@/lib/enums/harness";
import { AssessmentSessionEventKind, WorkbenchToolKind } from "@/lib/enums/workbench";
import { summarizeAiCollaborationTurns } from "@/lib/helpers/assessment-evals/summarize-ai-collaboration-turns";
import type { ReasoningSliceEvent } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EventInput<K extends AssessmentSessionEventKind> = {
  id: string;
  seconds: number;
  kind: K;
  agentSessionId: string | null;
  worktreeId?: string;
  payload: Extract<ReasoningSliceEvent, { kind: K }>["payload"];
};

type PromptInput = {
  id: string;
  seconds: number;
  agentSessionId: string;
  text: string;
  pastedCharCount?: number;
  permissionMode?: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const BASE = 1_700_000_000_000;

/** A stored event of any kind, cast once so per-variant shapes stay terse. */
function event<K extends AssessmentSessionEventKind>(input: EventInput<K>): ReasoningSliceEvent {
  const occurredAt = new Date(BASE + input.seconds * 1000);
  return {
    id: input.id,
    worktreeId: input.worktreeId ?? "wt_1",
    agentSessionId: input.agentSessionId,
    kind: input.kind,
    payload: input.payload,
    occurredAt,
    receivedAt: occurredAt,
  } as unknown as ReasoningSliceEvent;
}

const prompt = ({ id, seconds, agentSessionId, text, ...rest }: PromptInput) =>
  event({
    id,
    seconds,
    agentSessionId,
    kind: AssessmentSessionEventKind.PromptSubmitted,
    payload: {
      text,
      textTruncated: false,
      charCount: text.length,
      wordCount: 1,
      composeMs: 0,
      pastedCharCount: rest.pastedCharCount ?? 0,
      permissionMode: rest.permissionMode,
    },
  });

const tool = (id: string, seconds: number, toolKind: WorkbenchToolKind, isError = false) =>
  event({
    id,
    seconds,
    agentSessionId: "ses_1",
    kind: AssessmentSessionEventKind.AgentToolUsed,
    payload: { toolName: toolKind, toolKind, path: null, durationMs: 5, isError },
  });

const command = (id: string, seconds: number, text: string) =>
  event({
    id,
    seconds,
    agentSessionId: null,
    kind: AssessmentSessionEventKind.TerminalCommandExecuted,
    payload: { command: text, commandTruncated: false, exitCode: 0, durationMs: 5 },
  });

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const EVENTS: ReasoningSliceEvent[] = [
  prompt({ id: "p1", seconds: 0, agentSessionId: "ses_1", text: "plan a retry queue in src/queue.ts" }),
  tool("t1", 1, WorkbenchToolKind.FileEdit),
  command("c1", 2, "bun test"),
  prompt({ id: "p2", seconds: 10, agentSessionId: "ses_1", text: "ok go" }),
  tool("t2", 11, WorkbenchToolKind.FileWrite),
  tool("t3", 12, WorkbenchToolKind.Bash, true),
  event({
    id: "i1",
    seconds: 13,
    agentSessionId: "ses_1",
    kind: AssessmentSessionEventKind.AgentTurnInterrupted,
    payload: { durationMs: 5 },
  }),
  prompt({
    id: "p3",
    seconds: 20,
    agentSessionId: "ses_2",
    text: "fix this\n```\nTypeError\n```",
    permissionMode: ClaudePermissionMode.Plan,
  }),
  command("c2", 21, "ls"),
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("summarizeAiCollaborationTurns", () => {
  test("counts every prompt's shape per session", () => {
    const { sessions } = summarizeAiCollaborationTurns(EVENTS);
    const [first, second] = sessions;

    expect(sessions.map((session) => session.agentSessionId)).toEqual(["ses_1", "ses_2"]);
    expect(first).toMatchObject({
      promptCount: 2,
      shortPromptCount: 2,
      fileNamingPromptCount: 1,
      planPromptCount: 1,
      pastedPromptCount: 0,
    });
    expect(second).toMatchObject({ promptCount: 1, pastedPromptCount: 1, planPromptCount: 1 });
  });

  test("marks an edit turn checked only when the candidate acted before prompting again", () => {
    const [first] = summarizeAiCollaborationTurns(EVENTS).sessions;

    expect(first).toMatchObject({
      editTurnCount: 2,
      checkedEditTurnCount: 1,
      interruptedTurnCount: 1,
      failedTurnCount: 0,
      agentToolCallCount: 3,
      agentToolErrorCount: 1,
    });
  });

  test("gives each candidate command to the session last prompted in its worktree", () => {
    const { sessions, totals } = summarizeAiCollaborationTurns(EVENTS);

    expect(sessions[0]).toMatchObject({ candidateCommandCount: 1, candidateVerifyCommandCount: 1 });
    expect(sessions[1]).toMatchObject({ candidateCommandCount: 1, candidateVerifyCommandCount: 0 });
    expect(totals).toMatchObject({ promptCount: 3, candidateCommandCount: 2, editTurnCount: 2 });
  });

  test("returns zeroed totals when nothing was prompted", () => {
    const { sessions, totals } = summarizeAiCollaborationTurns([command("c1", 0, "bun test")]);

    expect(sessions).toEqual([]);
    expect(totals).toMatchObject({ promptCount: 0, medianPromptChars: 0, candidateCommandCount: 0 });
  });
});
