import { describe, expect, test } from "vitest";
import { CAPTURE_TRANSCRIPT_PAYLOAD_VERSION } from "@/lib/constants/capture";
import { CaptureBodyField, CaptureEventKind } from "@/lib/enums/capture";
import { ClaudeCompactTrigger } from "@/lib/enums/harness";
import { readClaudeTranscriptLines } from "@/lib/helpers/capture/read-claude-transcript-lines";
import { toTranscriptCaptureEvents } from "@/lib/helpers/capture/to-transcript-capture-events";
import {
  TRANSCRIPT_AGENT_ID,
  TRANSCRIPT_FINAL_REPLY,
  TRANSCRIPT_PROMPT_ID,
  TRANSCRIPT_SUBAGENT_TOOL_USE_ID,
  TRANSCRIPT_TOOL_USE_ID,
  transcriptSubagentLine,
  transcriptTurnLines,
} from "./transcript-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SCOPE_STARTED_AT = new Date("2026-10-04T09:00:00.000Z");
const RECEIVED_AT = new Date("2026-10-04T10:05:00.000Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toTranscriptCaptureEvents", () => {
  const events = toTranscriptCaptureEvents({
    entries: readClaudeTranscriptLines({ lines: transcriptTurnLines }),
    sentAt: RECEIVED_AT,
    receivedAt: RECEIVED_AT,
    scopeStartedAt: SCOPE_STARTED_AT,
  });

  test("keeps the turn's lines by kind and drops injected and summary lines", () => {
    expect(events.map(({ kind }) => kind)).toEqual([
      CaptureEventKind.TranscriptUserPrompt,
      CaptureEventKind.TranscriptAssistant,
      CaptureEventKind.TranscriptAssistant,
      CaptureEventKind.TranscriptAssistant,
      CaptureEventKind.TranscriptToolResults,
      CaptureEventKind.TranscriptAssistant,
      CaptureEventKind.TranscriptApiError,
      CaptureEventKind.TranscriptApiError,
      CaptureEventKind.TranscriptCompaction,
      CaptureEventKind.TranscriptQueuedCommand,
    ]);
    expect(
      events.every(
        ({ payloadVersion }) =>
          payloadVersion === CAPTURE_TRANSCRIPT_PAYLOAD_VERSION,
      ),
    ).toBe(true);
  });

  test("keys each event by its line's uuid", () => {
    expect(events[0]?.seq).toBe("11111111-0000-4000-8000-000000000001");
    expect(new Set(events.map(({ seq }) => seq)).size).toBe(events.length);
  });

  test("keeps a prompt's length and id, never its text", () => {
    expect(events[0]?.payload).toEqual({
      kind: CaptureEventKind.TranscriptUserPrompt,
      parentUuid: null,
      agentId: null,
      isSidechain: false,
      version: "2.1.286",
      promptId: TRANSCRIPT_PROMPT_ID,
      chars: "Add a health check route.".length,
    });
    expect(events[0]?.bodies).toEqual({});
  });

  test("keeps thinking as a count and length, and a tool use as its id and name", () => {
    expect(events[1]?.payload).toMatchObject({
      thinkingBlockCount: 1,
      thinkingChars: "Synthetic plan.".length,
      toolUses: [],
    });
    expect(events[3]?.payload).toMatchObject({
      toolUses: [{ toolUseId: TRANSCRIPT_TOOL_USE_ID, toolName: "Bash" }],
      thinkingBlockCount: 0,
    });
    expect(JSON.stringify(events)).not.toContain("ls src");
    expect(JSON.stringify(events)).not.toContain("Synthetic plan.");
  });

  test("stores assistant text as an assistant_message body", () => {
    expect(events[2]?.bodies).toEqual({
      [CaptureBodyField.AssistantMessage]: "I'll look at the routes first.",
    });
    expect(events[5]?.bodies).toEqual({
      [CaptureBodyField.AssistantMessage]: TRANSCRIPT_FINAL_REPLY,
    });
    expect(events[5]?.payload).toMatchObject({
      messageId: "msg_01SyntheticMessage00000002",
      model: "claude-opus-5-5",
      usage: { outputTokens: 25 },
    });
  });

  test("keeps tool results as sizes and outcomes", () => {
    expect(events[4]?.payload).toMatchObject({
      promptId: TRANSCRIPT_PROMPT_ID,
      isToolInterrupted: true,
      results: [
        { toolUseId: TRANSCRIPT_TOOL_USE_ID, isError: false, outputBytes: 7 },
      ],
    });
  });

  test("marks a retry as not final and the synthetic error reply as final", () => {
    expect(events[6]?.payload).toMatchObject({
      status: null,
      connectionCode: "ECONNRESET",
      retryAttempt: 1,
      maxRetries: 10,
      isFinal: false,
    });
    expect(events[7]?.payload).toMatchObject({
      status: 429,
      errorType: "rate_limit",
      isFinal: true,
    });
    expect(events[7]?.bodies).toEqual({});
  });

  test("keeps a compaction's trigger and pre-compaction tokens", () => {
    expect(events[8]?.payload).toMatchObject({
      trigger: ClaudeCompactTrigger.Auto,
      preTokens: 167_674,
    });
  });

  test("keeps a queued command's length, never its text", () => {
    expect(events[9]?.payload).toMatchObject({
      chars: "Also add a test.".length,
    });
    expect(JSON.stringify(events)).not.toContain("Also add a test.");
  });

  test("keeps a sub-agent's id on its own lines", () => {
    const [event] = toTranscriptCaptureEvents({
      entries: readClaudeTranscriptLines({ lines: [transcriptSubagentLine] }),
      sentAt: RECEIVED_AT,
      receivedAt: RECEIVED_AT,
      scopeStartedAt: SCOPE_STARTED_AT,
    });
    expect(event?.payload).toMatchObject({
      agentId: TRANSCRIPT_AGENT_ID,
      isSidechain: true,
      model: "claude-haiku-4-5-20251001",
      toolUses: [{ toolUseId: TRANSCRIPT_SUBAGENT_TOOL_USE_ID }],
    });
  });

  test("keeps the line's own time when the clocks agree", () => {
    expect(events[0]?.emitterOccurredAt).toEqual(
      new Date("2026-10-04T10:00:00.000Z"),
    );
    expect(events[0]?.occurredAt).toEqual(new Date("2026-10-04T10:00:00.000Z"));
    expect(events[0]?.sentAt).toEqual(RECEIVED_AT);
  });

  test("shifts a skewed client clock onto the server's, within the scope", () => {
    const [event] = toTranscriptCaptureEvents({
      entries: readClaudeTranscriptLines({ lines: transcriptTurnLines }),
      sentAt: new Date("2026-10-04T10:04:00.000Z"),
      receivedAt: RECEIVED_AT,
      scopeStartedAt: SCOPE_STARTED_AT,
    });
    expect(event?.occurredAt).toEqual(new Date("2026-10-04T10:01:00.000Z"));

    const [early] = toTranscriptCaptureEvents({
      entries: readClaudeTranscriptLines({ lines: transcriptTurnLines }),
      sentAt: RECEIVED_AT,
      receivedAt: RECEIVED_AT,
      scopeStartedAt: new Date("2026-10-04T10:00:01.000Z"),
    });
    expect(early?.occurredAt).toEqual(new Date("2026-10-04T10:00:01.000Z"));
  });
});
