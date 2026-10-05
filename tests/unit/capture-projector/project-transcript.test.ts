import { describe, expect, test } from "vitest";
import {
  AgentSpanKind,
  CaptureBodyField,
  CaptureCapability,
  CaptureSource,
} from "@/lib/enums/capture";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { readClaudeTranscriptLines } from "@/lib/helpers/capture/read-claude-transcript-lines";
import { toCaptureBody } from "@/lib/helpers/capture/to-capture-body";
import {
  toCaptureEventId,
  toCaptureStreamId,
} from "@/lib/helpers/capture/to-capture-ids";
import { toTranscriptCaptureEvents } from "@/lib/helpers/capture/to-transcript-capture-events";
import { projectTranscript } from "@/lib/helpers/capture-projector/project-transcript";
import {
  type ClaudeHookEvent,
  transcriptCapturePayloadSchema,
} from "@/lib/schemas";
import type {
  CaptureBodyContents,
  ProjectedCaptureStream,
  ProjectedTranscript,
  ProjectedTranscriptEvent,
} from "@/lib/types/capture";
import {
  TRANSCRIPT_FINAL_REPLY,
  TRANSCRIPT_PROMPT_ID,
  TRANSCRIPT_TOOL_USE_ID,
  transcriptFinalReplyLine,
  transcriptPromptLine,
  transcriptSubagentLine,
  transcriptToolResultLine,
  transcriptTurnLines,
} from "../capture/transcript-fixtures";
import {
  postCompactFixture,
  preCompactFixture,
  sessionStartStartupFixture,
  stopFixture,
  subagentStartFixture,
  userPromptSubmitFixture,
} from "../harness/claude-hook-fixtures";
import {
  atOffset,
  type HookStep,
  projectHooks,
  TEST_SCOPE_ID,
} from "./_capture-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CapturedTranscript = {
  stream: ProjectedCaptureStream;
  events: ProjectedTranscriptEvent[];
  bodies: CaptureBodyContents;
};

type ProjectScenarioInput = {
  hooks: readonly HookStep[];
  lines: readonly string[];
  sourceKey?: string;
};

type ProjectedScenario = {
  transcript: CapturedTranscript;
  projected: ProjectedTranscript;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SESSION_ID = userPromptSubmitFixture.session_id;

const BASH_POST: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PostToolUse,
  session_id: SESSION_ID,
  cwd: userPromptSubmitFixture.cwd,
  prompt_id: userPromptSubmitFixture.prompt_id,
  tool_name: "Bash",
  tool_use_id: TRANSCRIPT_TOOL_USE_ID,
  tool_input: { command: "ls src" },
  tool_response: { stdout: "app\nlib", stderr: "", interrupted: true },
};

const FINAL_STOP: ClaudeHookEvent = {
  ...stopFixture,
  last_assistant_message: TRANSCRIPT_FINAL_REPLY,
};

/** One turn whose Bash call, sub-agent and closing reply the transcript also holds, then a compaction. */
const TURN_HOOKS: readonly HookStep[] = [
  { event: sessionStartStartupFixture, atMs: -1_000 },
  { event: userPromptSubmitFixture, atMs: 0 },
  { event: BASH_POST, atMs: 4_000 },
  { event: subagentStartFixture, atMs: 4_500 },
  { event: FINAL_STOP, atMs: 6_100 },
  { event: preCompactFixture, atMs: 59_000 },
  { event: postCompactFixture, atMs: 62_000 },
];

const EARLIER_PROMPT: ClaudeHookEvent = {
  ...userPromptSubmitFixture,
  prompt_id: "prompt_00EARLIER",
};

/** A prompt line, its tool result and the reply chained to it: no tool span claims them. */
const PROMPT_ONLY_LINES = [
  transcriptPromptLine,
  transcriptToolResultLine,
  transcriptFinalReplyLine,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Captured the way the transcript route writes L0, then round-tripped through
// JSON as jsonb stores it, sorted by (occurred_at, id) as the projector expects.
async function toCapturedTranscript(
  lines: readonly string[],
  sourceKey: string,
): Promise<CapturedTranscript> {
  const streamId = await toCaptureStreamId({
    scopeId: TEST_SCOPE_ID,
    source: CaptureSource.AgentTranscript,
    sourceKey,
  });
  const inputs = toTranscriptCaptureEvents({
    entries: readClaudeTranscriptLines({ lines }),
    sentAt: atOffset(300_000),
    receivedAt: atOffset(300_000),
    scopeStartedAt: atOffset(-3_600_000),
  });
  const captured = await Promise.all(
    inputs.map(async (input) => {
      const text = input.bodies[CaptureBodyField.AssistantMessage];
      const body = text === undefined ? null : await toCaptureBody(text);
      const event: ProjectedTranscriptEvent = {
        id: await toCaptureEventId({ streamId, seq: input.seq }),
        streamId,
        seq: input.seq,
        payload: transcriptCapturePayloadSchema.parse(
          JSON.parse(JSON.stringify(input.payload)),
        ),
        bodyRefs:
          body === null
            ? {}
            : { [CaptureBodyField.AssistantMessage]: body.sha256 },
        occurredAt: input.occurredAt,
      };
      return { event, body };
    }),
  );
  return {
    stream: {
      id: streamId,
      source: CaptureSource.AgentTranscript,
      provider: AgentProviderKind.ClaudeCode,
      sourceKey,
      capabilities: Object.values(CaptureCapability),
    },
    events: captured
      .map(({ event }) => event)
      .toSorted(
        (left, right) =>
          left.occurredAt.getTime() - right.occurredAt.getTime() ||
          (left.id < right.id ? -1 : 1),
      ),
    bodies: new Map(
      captured.flatMap(({ body }) =>
        body === null ? [] : [[body.sha256, body.content] as const],
      ),
    ),
  };
}

async function projectScenario({
  hooks,
  lines,
  sourceKey = SESSION_ID,
}: ProjectScenarioInput): Promise<ProjectedScenario> {
  const projected = await projectHooks(hooks);
  const transcript = await toCapturedTranscript(lines, sourceKey);
  return {
    transcript,
    projected: await projectTranscript({
      scopeId: TEST_SCOPE_ID,
      streams: [...projected.streams, transcript.stream],
      events: transcript.events,
      bodies: new Map([...projected.bodies, ...transcript.bodies]),
      sessions: projected.sessions,
      turns: projected.turns,
      spans: projected.spans,
    }),
  };
}

function toSyntheticModelLine(): string {
  const line = JSON.parse(transcriptFinalReplyLine);
  return JSON.stringify({
    ...line,
    uuid: "22222222-0000-4000-8000-000000000099",
    parentUuid: line.uuid,
    timestamp: "2026-10-04T10:00:06.050Z",
    message: {
      ...line.message,
      id: "msg_01SyntheticMessage00000099",
      model: "<synthetic>",
      content: [{ type: "text", text: "No response requested." }],
    },
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("projectTranscript", () => {
  test("fills a turn's tokens once per message, with its model and thinking", async () => {
    const { projected } = await projectScenario({
      hooks: TURN_HOOKS,
      lines: transcriptTurnLines,
    });

    expect(projected.turns).toHaveLength(1);
    expect(projected.turns[0]).toMatchObject({
      model: "claude-opus-5-5",
      inputTokens: 8,
      outputTokens: 90 + 25,
      cacheReadTokens: 36_000,
      cacheCreationTokens: 2_400,
      thinkingBlockCount: 1,
      thinkingChars: "Synthetic plan.".length,
    });
  });

  test("keeps the last real model past Claude Code's synthetic replies", async () => {
    const { projected } = await projectScenario({
      hooks: TURN_HOOKS,
      lines: [...transcriptTurnLines, toSyntheticModelLine()],
    });

    expect(projected.turns[0]?.model).toBe("claude-opus-5-5");
  });

  test("sums a sub-agent's lines on its own session", async () => {
    const { projected } = await projectScenario({
      hooks: TURN_HOOKS,
      lines: [...transcriptTurnLines, transcriptSubagentLine],
    });

    const top = projected.sessions.find(
      ({ parentSessionId }) => parentSessionId === null,
    );
    const subagent = projected.sessions.find(
      ({ parentSessionId }) => parentSessionId !== null,
    );
    expect(top).toMatchObject({
      model: "claude-opus-5-5",
      outputTokens: 115,
    });
    expect(subagent).toMatchObject({
      model: "claude-haiku-4-5-20251001",
      outputTokens: 30,
    });
    expect(projected.turns[0]?.outputTokens).toBe(115);
  });

  test("makes a span of each reply between tool calls, never of the closing reply", async () => {
    const { projected } = await projectScenario({
      hooks: TURN_HOOKS,
      lines: transcriptTurnLines,
    });

    const replies = projected.spans.filter(
      ({ kind }) => kind === AgentSpanKind.AssistantMessage,
    );
    expect(replies).toHaveLength(1);
    expect(replies[0]).toMatchObject({
      turnId: projected.turns[0]?.id,
      startedAt: new Date("2026-10-04T10:00:02.500Z"),
      detail: { messageId: "msg_01SyntheticMessage00000001" },
    });
  });

  test("makes a span of each API error, retried or final", async () => {
    const { projected } = await projectScenario({
      hooks: TURN_HOOKS,
      lines: transcriptTurnLines,
    });

    const errors = projected.spans.filter(
      ({ kind }) => kind === AgentSpanKind.ApiError,
    );
    expect(errors.map(({ detail }) => detail)).toEqual([
      {
        kind: AgentSpanKind.ApiError,
        status: null,
        connectionCode: "ECONNRESET",
        retryAttempt: 1,
        maxRetries: 10,
        isFinal: false,
      },
      {
        kind: AgentSpanKind.ApiError,
        status: 429,
        connectionCode: null,
        retryAttempt: null,
        maxRetries: null,
        isFinal: true,
      },
    ]);
    expect(
      errors.every(({ turnId }) => turnId === projected.turns[0]?.id),
    ).toBe(true);
  });

  test("adds the transcript's pre-compaction tokens to the compaction span", async () => {
    const { projected } = await projectScenario({
      hooks: TURN_HOOKS,
      lines: transcriptTurnLines,
    });

    const compaction = projected.spans.find(
      ({ kind }) => kind === AgentSpanKind.Compaction,
    );
    expect(compaction?.detail).toMatchObject({ preTokens: 167_674 });
  });

  test("counts the lines no turn claims as unmatched on their stream", async () => {
    const { transcript, projected } = await projectScenario({
      hooks: TURN_HOOKS,
      lines: transcriptTurnLines,
    });

    // The compaction boundary and the queued command land after the turn ended.
    expect(projected.unmatchedCountByStreamId).toEqual({
      [transcript.stream.id]: 2,
    });
  });

  test("leaves every line unmatched when its session has no hooks", async () => {
    const { transcript, projected } = await projectScenario({
      hooks: TURN_HOOKS,
      lines: transcriptTurnLines,
      sourceKey: "0f0f0f0f-0000-4000-8000-000000000000",
    });

    expect(projected.unmatchedCountByStreamId).toEqual({
      [transcript.stream.id]: transcript.events.length,
    });
    expect(projected.turns[0]?.outputTokens).toBeNull();
  });

  test("pairs a prompt with its turn by id when the hook's prompt id matches", async () => {
    const { projected } = await projectScenario({
      hooks: [
        { event: EARLIER_PROMPT, atMs: -30_000 },
        { event: stopFixture, atMs: -20_000 },
        {
          event: {
            ...userPromptSubmitFixture,
            prompt_id: TRANSCRIPT_PROMPT_ID,
          },
          atMs: 0,
        },
        { event: FINAL_STOP, atMs: 9_000 },
      ],
      lines: PROMPT_ONLY_LINES,
    });

    const [earlier, later] = projected.turns.toSorted(
      (left, right) => left.ordinal - right.ordinal,
    );
    expect(earlier?.outputTokens).toBeNull();
    expect(later?.outputTokens).toBe(25);
  });

  test("pairs prompts with turns by position when no prompt id matches", async () => {
    const { projected } = await projectScenario({
      hooks: [
        { event: EARLIER_PROMPT, atMs: -30_000 },
        { event: stopFixture, atMs: -20_000 },
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: FINAL_STOP, atMs: 9_000 },
      ],
      lines: PROMPT_ONLY_LINES,
    });

    const [earlier, later] = projected.turns.toSorted(
      (left, right) => left.ordinal - right.ordinal,
    );
    expect(earlier?.outputTokens).toBe(25);
    expect(later?.outputTokens).toBeNull();
  });
});
