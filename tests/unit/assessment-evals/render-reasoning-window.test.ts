import { describe, expect, test, vi } from "vitest";
import {
  AgentTranscriptEntryKind,
  AssessmentSessionEventKind,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import { renderAiCollaborationSessionWindows } from "@/lib/helpers/assessment-evals/render-ai-collaboration-session-windows";
import { renderReasoningWindow } from "@/lib/helpers/assessment-evals/render-reasoning-window";
import { toReasoningWindowRange } from "@/lib/helpers/assessment-evals/to-reasoning-window-range";
import type { AgentTranscriptEntry } from "@/lib/schemas";
import type {
  AiCollaborationSessionRows,
  AiCollaborationSessionWatermark,
  ReasoningWindowPlacement,
  RecordedReasoningSliceMessage,
} from "@/lib/types/assessment-evals";
import type { ReasoningSliceEvent } from "@/lib/types/workbench";

// Small windows, so a short fixture spans many of them and outgrows the cap.
vi.mock("@/lib/constants/assessment-evals", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/constants/assessment-evals")>()),
  ASSESSMENT_EVAL_AI_WINDOW_MAX_CHARS: 160,
  ASSESSMENT_EVAL_AI_SESSION_CHUNK_CHARS: 120,
  ASSESSMENT_EVAL_AI_MAX_WINDOWS_PER_SESSION: 6,
}));

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const BASE = Date.parse("2026-09-26T10:00:00.000Z");
const SESSION_ID = "ses_1";
const WORKTREE_ID = "wt_1";
const TURN_COUNT = 12;
const TURN_MS = 100;
const RESULT_DELAY_MS = 250;

type FixtureSession = {
  events: ReasoningSliceEvent[];
  messages: RecordedReasoningSliceMessage[];
};

type FixtureEventInput = {
  id: string;
  ms: number;
  kind: AssessmentSessionEventKind;
  payload: Record<string, unknown>;
  isWorktreeOnly?: boolean;
  recordedMs?: number;
};

const at = (ms: number): Date => new Date(BASE + ms);

/** A stored session event, cast once as the slice tests do. */
function eventOf({
  id,
  ms,
  kind,
  payload,
  isWorktreeOnly = false,
  recordedMs = ms,
}: FixtureEventInput): ReasoningSliceEvent {
  return {
    id,
    kind,
    worktreeId: WORKTREE_ID,
    agentSessionId: isWorktreeOnly ? null : SESSION_ID,
    payload,
    occurredAt: at(ms),
    receivedAt: at(recordedMs),
  } as unknown as ReasoningSliceEvent;
}

/** A stored transcript row, recorded when it occurred. */
function messageOf(ordinal: number, ms: number, entry: AgentTranscriptEntry): RecordedReasoningSliceMessage {
  return { agentSessionId: SESSION_ID, ordinal, occurredAt: at(ms), createdAt: at(ms), entry };
}

const promptEvent = (id: string, ms: number, recordedMs = ms): ReasoningSliceEvent =>
  eventOf({
    id,
    ms,
    recordedMs,
    kind: AssessmentSessionEventKind.PromptSubmitted,
    payload: {
      text: `do step ${id}`,
      textTruncated: false,
      charCount: 10,
      wordCount: 3,
      composeMs: 0,
      pastedCharCount: 0,
    },
  });

const toolEvent = (id: string, ms: number, toolName: string): ReasoningSliceEvent =>
  eventOf({
    id,
    ms,
    kind: AssessmentSessionEventKind.AgentToolUsed,
    payload: { toolName, toolKind: WorkbenchToolKind.Other, path: null, durationMs: 1, isError: false },
  });

const worktreeEvent = (id: string, ms: number): ReasoningSliceEvent =>
  eventOf({
    id,
    ms,
    isWorktreeOnly: true,
    kind: AssessmentSessionEventKind.DiffFileViewed,
    payload: { path: `src/${id}.ts` },
  });

// Each turn: a prompt, the agent's reply, a shell call whose result lands two
// turns later, and three things at one millisecond, two of them worktree-only.
/** A session whose transcript has tool calls, with worktree events at and past its span's ends. */
function transcriptSession(): FixtureSession {
  const turns = Array.from({ length: TURN_COUNT }, (_unused, turn) => {
    const start = turn * TURN_MS;
    const ordinal = turn * 3;
    return {
      events: [
        promptEvent(`p${turn}`, start),
        toolEvent(`u${turn}`, start + 2, "Bash"),
        eventOf({
          id: `s${turn}`,
          ms: start + 2,
          isWorktreeOnly: true,
          kind: AssessmentSessionEventKind.FileSaved,
          payload: { path: "src/queue.ts", linesAdded: 2, linesRemoved: 1 },
        }),
        worktreeEvent(`d${turn}`, start + 3),
      ],
      messages: [
        messageOf(ordinal, start + 1, {
          kind: AgentTranscriptEntryKind.AssistantText,
          text: `on it ${turn}`,
          isPartial: false,
        }),
        messageOf(ordinal + 1, start + 2, {
          kind: AgentTranscriptEntryKind.ToolUse,
          toolUseId: `tu_${turn}`,
          toolName: "Bash",
          toolKind: WorkbenchToolKind.Bash,
          detail: { toolKind: WorkbenchToolKind.Bash, command: `bun test ${turn}`, description: null },
        }),
        messageOf(ordinal + 2, start + RESULT_DELAY_MS, {
          kind: AgentTranscriptEntryKind.ToolResult,
          toolUseId: `tu_${turn}`,
          isError: true,
          output: { text: `fail ${turn}`, omittedChars: 0 },
          durationMs: 1,
        }),
      ],
    };
  });
  const spanEnd = (TURN_COUNT - 1) * TURN_MS + RESULT_DELAY_MS;
  return {
    events: [
      worktreeEvent("before_span", -1),
      ...turns.flatMap((turn) => turn.events),
      worktreeEvent("span_end", spanEnd),
      worktreeEvent("after_span", spanEnd + 1),
    ],
    messages: turns.flatMap((turn) => turn.messages),
  };
}

// No transcript, so the name-only tool events render, collapsed into runs.
/** A session of prompts and tool-event runs. */
function eventOnlySession(): FixtureSession {
  const tools = ["Bash", "Read", "Edit"];
  const events = Array.from({ length: TURN_COUNT }, (_unused, turn) => {
    const start = turn * TURN_MS;
    return [
      promptEvent(`p${turn}`, start),
      ...Array.from({ length: 2 + (turn % 3) }, (_unusedRun, step) =>
        toolEvent(`u${turn}_${step}`, start + 1 + step, tools[turn % tools.length] ?? "Bash"),
      ),
      toolEvent(`v${turn}`, start + 10, "Grep"),
      worktreeEvent(`d${turn}`, start + 10),
    ];
  }).flat();
  return { events, messages: [] };
}

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The rows a full load reads: every session row, and worktree events inside the span. */
function fullRowsOf(session: FixtureSession, watermark: AiCollaborationSessionWatermark): AiCollaborationSessionRows {
  const spanStart = Date.parse(watermark.spanStartAt);
  const spanEnd = Date.parse(watermark.spanEndAt);
  return {
    messages: session.messages,
    events: session.events.filter(
      (event) =>
        event.agentSessionId === SESSION_ID ||
        (event.occurredAt.getTime() >= spanStart && event.occurredAt.getTime() <= spanEnd),
    ),
  };
}

/** The watermark a list step takes from a session's rows. */
function watermarkOf(session: FixtureSession): AiCollaborationSessionWatermark {
  const sessionTimes = [
    ...session.messages.map((message) => message.occurredAt.getTime()),
    ...session.events
      .filter((event) => event.agentSessionId === SESSION_ID)
      .map((event) => event.occurredAt.getTime()),
  ];
  const spanStartAt = new Date(Math.min(...sessionTimes)).toISOString();
  const spanEndAt = new Date(Math.max(...sessionTimes)).toISOString();
  const rows = fullRowsOf(session, {
    worktreeId: WORKTREE_ID,
    spanStartAt,
    spanEndAt,
    recordedThroughAt: spanEndAt,
    hasTranscriptToolCalls: false,
  });
  return {
    worktreeId: WORKTREE_ID,
    spanStartAt,
    spanEndAt,
    recordedThroughAt: new Date(
      Math.max(
        ...session.messages.map((message) => message.createdAt.getTime()),
        ...rows.events.map((event) => event.receivedAt.getTime()),
      ),
    ).toISOString(),
    hasTranscriptToolCalls: session.messages.some(
      ({ entry }) => entry.kind === AgentTranscriptEntryKind.ToolUse,
    ),
  };
}

/** The rows a bounded load reads for one window, filtered as its queries filter them. */
function windowRowsOf(session: FixtureSession, placement: ReasoningWindowPlacement): AiCollaborationSessionRows {
  const range = toReasoningWindowRange(placement);
  const isInRange = (time: Date) => time >= range.from && time < range.to;
  const isRecorded = (time: Date) => time < range.recordedBefore;

  const rangeMessages = session.messages.filter(
    (message) => isInRange(message.occurredAt) && isRecorded(message.createdAt),
  );
  const toolUseIds = new Set(
    rangeMessages.flatMap(({ entry }) =>
      entry.kind === AgentTranscriptEntryKind.ToolUse ? [entry.toolUseId] : [],
    ),
  );
  const toolResults = session.messages.filter(
    (message) =>
      message.entry.kind === AgentTranscriptEntryKind.ToolResult &&
      toolUseIds.has(message.entry.toolUseId) &&
      isRecorded(message.createdAt) &&
      !rangeMessages.includes(message),
  );
  const events = session.events.filter(
    (event) =>
      isInRange(event.occurredAt) &&
      isRecorded(event.receivedAt) &&
      (event.agentSessionId === SESSION_ID ||
        (event.occurredAt >= range.spanStart && event.occurredAt <= range.spanEnd)),
  );
  return {
    events,
    messages: [...rangeMessages, ...toolResults].toSorted((left, right) => left.ordinal - right.ordinal),
  };
}

/** Render every window of a session from its bounds, as the digest steps do. */
function renderEachWindow(listed: FixtureSession, read: FixtureSession = listed) {
  const watermark = watermarkOf(listed);
  const full = renderAiCollaborationSessionWindows(fullRowsOf(listed, watermark));
  const rendered = full.bounds.map((bounds) =>
    renderReasoningWindow({
      agentSessionId: SESSION_ID,
      ...windowRowsOf(read, { watermark, bounds }),
      watermark,
      bounds,
    }),
  );
  return { full, watermark, rendered };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("renderReasoningWindow", () => {
  test("renders every window of a transcript session exactly as the full render does", () => {
    const { full, rendered } = renderEachWindow(transcriptSession());

    expect(full.windows.length).toBeGreaterThan(3);
    expect(full.omittedWindowCount).toBeGreaterThan(0);
    expect(full.windows.some((window) => window.text.includes("→ failed: fail"))).toBe(true);
    expect(full.windows.some((window) => window.text.includes("E:span_end"))).toBe(true);
    expect(full.windows.some((window) => window.text.includes("E:after_span"))).toBe(false);
    expect(full.bounds.at(-1)?.endKey).toBeNull();
    expect(rendered).toEqual(full.windows);
  });

  test("renders every window of a session of collapsed tool runs exactly as the full render does", () => {
    const { full, rendered } = renderEachWindow(eventOnlySession());

    const lastLines = full.windows.map((window) => window.text.split("\n").at(-1) ?? "");
    expect(lastLines.some((line) => /agent ran \w+ ×\d+$/.test(line))).toBe(true);
    expect(rendered).toEqual(full.windows);
  });

  test("ignores a row recorded after the watermark", () => {
    const listed = transcriptSession();
    const late = promptEvent("late", 1, (TURN_COUNT + 10) * TURN_MS);
    const { full, rendered } = renderEachWindow(listed, {
      ...listed,
      events: [...listed.events, late],
    });

    expect(rendered).toEqual(full.windows);
  });

  test("is null when a row recorded under the watermark lands inside the window", () => {
    const listed = transcriptSession();
    const straggler = promptEvent("straggler", 1, 0);
    const { rendered } = renderEachWindow(listed, {
      ...listed,
      events: [...listed.events, straggler],
    });

    expect(rendered[0]).toBeNull();
    expect(rendered.slice(1).every((window) => window !== null)).toBe(true);
  });

  test("is null when the bounds no longer fit the render", () => {
    const session = transcriptSession();
    const watermark = watermarkOf(session);
    const { bounds } = renderAiCollaborationSessionWindows(fullRowsOf(session, watermark));
    const first = bounds[0];
    if (first === undefined) throw new Error("fixture has no windows");

    const tampered = { ...first, lineCount: first.lineCount + 1 };
    expect(
      renderReasoningWindow({
        agentSessionId: SESSION_ID,
        ...windowRowsOf(session, { watermark, bounds: tampered }),
        watermark,
        bounds: tampered,
      }),
    ).toBeNull();
  });
});
