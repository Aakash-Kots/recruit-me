import { describe, expect, test } from "vitest";
import {
  AgentSystemNoteKind,
  AgentTranscriptEntryKind,
  AssessmentSessionEventKind,
  ReasoningSliceDetail,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import { buildReasoningSlice } from "@/lib/helpers/workbench/build-reasoning-slice";
import type { AgentTranscriptEntry } from "@/lib/schemas";
import type {
  BuildReasoningSliceInput,
  ReasoningSliceEvent,
  ReasoningSliceMessage,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const BASE = 1_700_000_000_000;
const at = (seconds: number): Date => new Date(BASE + seconds * 1000);

/** A stored slice event of any kind, cast once so per-variant shapes stay terse. */
function event<K extends AssessmentSessionEventKind>(input: {
  id: string;
  seconds: number;
  kind: K;
  payload: Extract<ReasoningSliceEvent, { kind: K }>["payload"];
}): ReasoningSliceEvent {
  return {
    id: input.id,
    worktreeId: null,
    agentSessionId: "sess_1",
    kind: input.kind,
    payload: input.payload,
    occurredAt: at(input.seconds),
    receivedAt: at(input.seconds),
  } as unknown as ReasoningSliceEvent;
}

const prompt = (
  id: string,
  seconds: number,
  text: string,
): ReasoningSliceEvent =>
  event({
    id,
    seconds,
    kind: AssessmentSessionEventKind.PromptSubmitted,
    payload: {
      text,
      textTruncated: false,
      charCount: text.length,
      wordCount: 1,
      composeMs: 0,
      pastedCharCount: 0,
    },
  });

const toolUse = (id: string, seconds: number): ReasoningSliceEvent =>
  event({
    id,
    seconds,
    kind: AssessmentSessionEventKind.AgentToolUsed,
    payload: {
      toolName: "Bash",
      toolKind: WorkbenchToolKind.Bash,
      path: null,
      durationMs: 10,
      isError: false,
    },
  });

const heartbeat = (id: string, seconds: number): ReasoningSliceEvent =>
  event({
    id,
    seconds,
    kind: AssessmentSessionEventKind.WorkbenchHeartbeat,
    payload: { visible: true, focused: true, activeSurface: null },
  });

const idleEnded = (
  id: string,
  seconds: number,
  idleMs: number,
): ReasoningSliceEvent =>
  event({
    id,
    seconds,
    kind: AssessmentSessionEventKind.IdleEnded,
    payload: { idleMs },
  });

const fileSaved = (id: string, seconds: number): ReasoningSliceEvent =>
  event({
    id,
    seconds,
    kind: AssessmentSessionEventKind.FileSaved,
    payload: { path: "src/x.ts", linesAdded: 3, linesRemoved: 1 },
  });

const terminalCommand = (
  id: string,
  seconds: number,
  command: string,
): ReasoningSliceEvent =>
  event({
    id,
    seconds,
    kind: AssessmentSessionEventKind.TerminalCommandExecuted,
    payload: { command, commandTruncated: false, exitCode: 0, durationMs: 5 },
  });

const message = (
  ordinal: number,
  seconds: number,
  entry: AgentTranscriptEntry,
): ReasoningSliceMessage => ({
  agentSessionId: "sess_1",
  ordinal,
  occurredAt: at(seconds),
  entry,
});

const bashCall = (ordinal: number, seconds: number, command: string): ReasoningSliceMessage =>
  message(ordinal, seconds, {
    kind: AgentTranscriptEntryKind.ToolUse,
    toolUseId: `tu_${ordinal}`,
    toolName: "Bash",
    toolKind: WorkbenchToolKind.Bash,
    detail: { toolKind: WorkbenchToolKind.Bash, command, description: null },
  });

const toolResult = (
  ordinal: number,
  seconds: number,
  toolUseId: string,
  input: { isError: boolean; output: string },
): ReasoningSliceMessage =>
  message(ordinal, seconds, {
    kind: AgentTranscriptEntryKind.ToolResult,
    toolUseId,
    isError: input.isError,
    output: { text: input.output, omittedChars: 0 },
    durationMs: 5,
  });

const sliceOf = (
  events: ReasoningSliceEvent[],
  priorLastNodeEndedAt: string | null = null,
): BuildReasoningSliceInput => ({
  events,
  messages: [],
  commits: [],
  priorLastNodeEndedAt,
});

const textOf = (events: ReasoningSliceEvent[]): string =>
  buildReasoningSlice(sliceOf(events))
    .chunks.map((chunk) => chunk.text)
    .join("\n");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildReasoningSlice", () => {
  test("drops heartbeats entirely", () => {
    const result = buildReasoningSlice(
      sliceOf([heartbeat("h1", 0), prompt("p1", 1, "do the thing")]),
    );
    const lines = result.chunks.flatMap((chunk) => chunk.text.split("\n"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("prompt: do the thing");
  });

  test("renders a 12-minute idle as a gap line but drops a 4-minute idle", () => {
    expect(textOf([idleEnded("i1", 0, 12 * 60_000)])).toContain("… idle 12m …");
    expect(textOf([idleEnded("i2", 0, 4 * 60_000)])).toBe("");
  });

  test("renders a save with path and counts and never raw edit text", () => {
    const text = textOf([fileSaved("f1", 0)]);
    expect(text).toContain("saved src/x.ts (+3/");
    expect(text).not.toMatch(/oldText|newText/);
  });

  test("collapses consecutive same-tool uses into one run-length line", () => {
    const text = textOf([
      toolUse("u1", 0),
      toolUse("u2", 1),
      toolUse("u3", 2),
    ]);
    expect(text).toBe("[E:u1] agent ran Bash ×3");
  });

  test("tags an item older than the prior last node as late", () => {
    const text = textOf([prompt("p1", 50, "old"), prompt("p2", 150, "new")]);
    const withCutoff = buildReasoningSlice(
      sliceOf(
        [prompt("p1", 50, "old"), prompt("p2", 150, "new")],
        at(100).toISOString(),
      ),
    )
      .chunks.map((chunk) => chunk.text)
      .join("\n");

    expect(text).not.toContain("(late)");
    expect(withCutoff).toContain("[E:p1] prompt: old (late)");
    expect(withCutoff).not.toContain("[E:p2] prompt: new (late)");
  });

  test("is byte-identical for the same input", () => {
    const input = sliceOf([
      prompt("p1", 0, "one"),
      toolUse("u1", 1),
      fileSaved("f1", 2),
    ]);
    expect(buildReasoningSlice(input)).toEqual(buildReasoningSlice(input));
  });

  test("splits at prompt boundaries once a chunk exceeds the size cap", () => {
    const big = "x".repeat(2_100);
    const block = (prefix: string, offset: number): ReasoningSliceEvent[] =>
      Array.from({ length: 25 }, (_unused, index) =>
        terminalCommand(`${prefix}${index}`, offset + index, big),
      );

    const events = [
      prompt("pa", 0, "first"),
      ...block("a", 1),
      prompt("pb", 100, "second"),
      ...block("b", 101),
      prompt("pc", 200, "third"),
      terminalCommand("tail", 201, big),
    ];

    const result = buildReasoningSlice(sliceOf(events));
    expect(result.chunks).toHaveLength(3);
    expect(result.chunks[0]?.key).toBe("E:pa");
    expect(result.chunks[1]?.key).toBe("E:pb");
    expect(result.chunks[2]?.key).toBe("E:pc");
  });

  test("splits at every prompt past a smaller chunk cap when one is given", () => {
    const events = [
      prompt("pa", 0, "first"),
      terminalCommand("ta", 1, "x".repeat(200)),
      prompt("pb", 2, "second"),
      terminalCommand("tb", 3, "x".repeat(200)),
      prompt("pc", 4, "third"),
    ];

    expect(buildReasoningSlice(sliceOf(events)).chunks).toHaveLength(1);
    const result = buildReasoningSlice({ ...sliceOf(events), chunkMaxChars: 100 });
    expect(result.chunks.map((chunk) => chunk.key)).toEqual([
      "E:pa",
      "E:pb",
      "E:pc",
    ]);
  });

  test("renders a full slice's tool calls with their targets and failures", () => {
    const messages = [
      message(0, 0, {
        kind: AgentTranscriptEntryKind.ToolUse,
        toolUseId: "tu_edit",
        toolName: "Edit",
        toolKind: WorkbenchToolKind.FileEdit,
        detail: {
          toolKind: WorkbenchToolKind.FileEdit,
          path: "src/queue.ts",
          oldText: "a\nb",
          newText: "a\nb\nc",
        },
      }),
      bashCall(1, 1, "bun test"),
      toolResult(2, 2, "tu_1", { isError: true, output: "1 failing\nexpected 3" }),
    ];

    const text = buildReasoningSlice({
      ...sliceOf([]),
      messages,
      detail: ReasoningSliceDetail.Full,
    })
      .chunks.map((chunk) => chunk.text)
      .join("\n");

    expect(text).toContain("[M:sess_1#0] agent ran Edit: src/queue.ts (−2/+3 lines)");
    expect(text).toContain("[M:sess_1#1] agent ran Bash: bun test → failed: 1 failing expected 3");
    expect(text).not.toContain("M:sess_1#2");
  });

  test("drops a full slice's name-only tool events where the transcript has the calls", () => {
    const input = {
      ...sliceOf([toolUse("u1", 0)]),
      messages: [bashCall(0, 0, "ls")],
    };

    const full = buildReasoningSlice({ ...input, detail: ReasoningSliceDetail.Full })
      .chunks.map((chunk) => chunk.text)
      .join("\n");

    expect(full).toBe("[M:sess_1#0] agent ran Bash: ls");
    expect(buildReasoningSlice(input).chunks.map((chunk) => chunk.text).join("\n")).toBe(
      "[E:u1] agent ran Bash",
    );
  });

  test("keeps a compaction summary only in a full slice", () => {
    const input = {
      ...sliceOf([]),
      messages: [
        message(0, 0, {
          kind: AgentTranscriptEntryKind.SystemNote,
          note: AgentSystemNoteKind.ContextCompacted,
          detail: "Built the queue; retries next.",
        }),
      ],
    };

    expect(buildReasoningSlice(input).chunks).toHaveLength(0);
    expect(
      buildReasoningSlice({ ...input, detail: ReasoningSliceDetail.Full }).chunks[0]?.text,
    ).toBe("[M:sess_1#0] context compacted: Built the queue; retries next.");
  });
});
