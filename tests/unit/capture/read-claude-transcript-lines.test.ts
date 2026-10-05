import { describe, expect, test } from "vitest";
import {
  ClaudeCompactTrigger,
  ClaudeQueuedCommandMode,
  ClaudeTranscriptAttachmentType,
  ClaudeTranscriptBlockType,
  ClaudeTranscriptLineType,
  ClaudeTranscriptSystemSubtype,
} from "@/lib/enums/harness";
import { readClaudeTranscriptLines } from "@/lib/helpers/capture/read-claude-transcript-lines";
import {
  TRANSCRIPT_AGENT_ID,
  TRANSCRIPT_PROMPT_ID,
  TRANSCRIPT_TOOL_USE_ID,
  transcriptApiErrorMessageLine,
  transcriptApiErrorRetryLine,
  transcriptCompactBoundaryLine,
  transcriptPeerMessageLine,
  transcriptPromptLine,
  transcriptSkippedLines,
  transcriptSubagentLine,
  transcriptToolResultLine,
  transcriptTurnLines,
} from "./transcript-fixtures";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function parseOne(line: Record<string, unknown>) {
  return readClaudeTranscriptLines({ lines: [JSON.stringify(line)] });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readClaudeTranscriptLines", () => {
  test("keeps the line context, including the prompt id", () => {
    const [entry] = readClaudeTranscriptLines({
      lines: [transcriptPromptLine],
    });
    expect(entry).toMatchObject({
      lineType: ClaudeTranscriptLineType.User,
      version: "2.1.286",
      timestamp: "2026-10-04T10:00:00.000Z",
      uuid: "11111111-0000-4000-8000-000000000001",
      parentUuid: null,
      promptId: TRANSCRIPT_PROMPT_ID,
      isSidechain: false,
      agentId: null,
      blocks: [
        {
          blockType: ClaudeTranscriptBlockType.Text,
          text: "Add a health check route.",
        },
      ],
      isHumanOrigin: true,
    });
  });

  test("keeps no path, branch or entrypoint from the line", () => {
    const [entry] = readClaudeTranscriptLines({
      lines: [transcriptPromptLine],
    });
    expect(entry).not.toHaveProperty("cwd");
    expect(entry).not.toHaveProperty("gitBranch");
    expect(entry).not.toHaveProperty("entrypoint");
  });

  test("reads tool results as sizes and marks interrupted lines", () => {
    const [entry] = readClaudeTranscriptLines({
      lines: [transcriptToolResultLine],
    });
    expect(entry).toMatchObject({
      promptId: TRANSCRIPT_PROMPT_ID,
      isHumanOrigin: true,
      isToolInterrupted: true,
      blocks: [
        {
          blockType: ClaudeTranscriptBlockType.ToolResult,
          toolUseId: TRANSCRIPT_TOOL_USE_ID,
          isError: false,
          outputBytes: 7,
        },
      ],
    });
  });

  test("marks a user line from another session as not human", () => {
    const [entry] = readClaudeTranscriptLines({
      lines: [transcriptPeerMessageLine],
    });
    expect(entry).toMatchObject({ isHumanOrigin: false });
  });

  test("reads an assistant line's blocks, message id and usage, without tool input", () => {
    const [entry] = parseOne({
      type: "assistant",
      requestId: "req-1",
      message: {
        id: "msg-1",
        role: "assistant",
        model: "claude-opus-5-5",
        content: [
          { type: "thinking", thinking: "abcd" },
          {
            type: "tool_use",
            id: "t-1",
            name: "Bash",
            input: { command: "ls" },
          },
          { type: "redacted_thinking", data: "x" },
        ],
        usage: {
          input_tokens: 3,
          output_tokens: 5,
          cache_read_input_tokens: 7,
          cache_creation_input_tokens: 11,
        },
      },
    });
    expect(entry).toMatchObject({
      lineType: ClaudeTranscriptLineType.Assistant,
      messageId: "msg-1",
      requestId: "req-1",
      model: "claude-opus-5-5",
      apiErrorStatus: null,
      usage: {
        inputTokens: 3,
        outputTokens: 5,
        cacheReadInputTokens: 7,
        cacheCreationInputTokens: 11,
      },
      blocks: [
        { blockType: ClaudeTranscriptBlockType.Thinking, thinkingChars: 4 },
        {
          blockType: ClaudeTranscriptBlockType.ToolUse,
          toolUseId: "t-1",
          toolName: "Bash",
        },
      ],
    });
    expect(JSON.stringify(entry)).not.toContain(`"input"`);
  });

  test("reads a failed request's status from its synthetic reply", () => {
    const [entry] = readClaudeTranscriptLines({
      lines: [transcriptApiErrorMessageLine],
    });
    expect(entry).toMatchObject({
      lineType: ClaudeTranscriptLineType.Assistant,
      isApiErrorMessage: true,
      errorType: "rate_limit",
      apiErrorStatus: 429,
    });
  });

  test("reads compaction and api-error system lines and skips other subtypes", () => {
    const entries = readClaudeTranscriptLines({
      lines: [
        transcriptCompactBoundaryLine,
        transcriptApiErrorRetryLine,
        JSON.stringify({
          type: "system",
          subtype: "api_error",
          error: { status: 529 },
        }),
        JSON.stringify({ type: "system", subtype: "stop_hook_summary" }),
      ],
    });
    expect(entries).toMatchObject([
      {
        subtype: ClaudeTranscriptSystemSubtype.CompactBoundary,
        parentUuid: null,
        trigger: ClaudeCompactTrigger.Auto,
        preCompactTokens: 167_674,
      },
      {
        subtype: ClaudeTranscriptSystemSubtype.ApiError,
        httpStatus: null,
        connectionCode: "ECONNRESET",
        retryAttempt: 1,
        maxRetries: 10,
      },
      {
        subtype: ClaudeTranscriptSystemSubtype.ApiError,
        httpStatus: 529,
        connectionCode: null,
        retryAttempt: null,
        maxRetries: null,
      },
    ]);
  });

  test("keeps queued commands and skips every other attachment", () => {
    const entries = readClaudeTranscriptLines({
      lines: [
        JSON.stringify({
          type: "attachment",
          attachment: {
            type: "queued_command",
            prompt: "also fix the test",
            commandMode: "prompt",
          },
        }),
        JSON.stringify({
          type: "attachment",
          attachment: { type: "nested_memory", content: "CLAUDE.md body" },
        }),
      ],
    });
    expect(entries).toMatchObject([
      {
        lineType: ClaudeTranscriptLineType.Attachment,
        attachmentType: ClaudeTranscriptAttachmentType.QueuedCommand,
        commandMode: ClaudeQueuedCommandMode.Prompt,
        blocks: [
          {
            blockType: ClaudeTranscriptBlockType.Text,
            text: "also fix the test",
          },
        ],
      },
    ]);
  });

  test("keeps a sub-agent line's agent id and sidechain flag", () => {
    const [entry] = readClaudeTranscriptLines({
      lines: [transcriptSubagentLine],
    });
    expect(entry).toMatchObject({
      lineType: ClaudeTranscriptLineType.Assistant,
      isSidechain: true,
      agentId: TRANSCRIPT_AGENT_ID,
      model: "claude-haiku-4-5-20251001",
    });
  });

  test("skips every line type it does not keep, including titles", () => {
    expect(
      readClaudeTranscriptLines({ lines: transcriptSkippedLines }),
    ).toEqual([]);
  });

  test("keeps one entry per kept line of a whole turn", () => {
    const entries = readClaudeTranscriptLines({ lines: transcriptTurnLines });
    expect(entries).toHaveLength(transcriptTurnLines.length);
  });

  test("skips blank lines, bad JSON and unknown line types without throwing", () => {
    const entries = readClaudeTranscriptLines({
      lines: [
        "",
        "{not json",
        JSON.stringify({ type: "last-prompt", lastPrompt: "secret prompt" }),
        JSON.stringify({ type: "mode", mode: "plan" }),
        JSON.stringify("a bare string"),
        JSON.stringify({
          type: "assistant",
          message: { role: "assistant", content: "ok" },
        }),
      ],
    });
    expect(entries).toHaveLength(1);
    expect(entries[0]?.lineType).toBe(ClaudeTranscriptLineType.Assistant);
  });

  test("falls back to the message role when the line type is missing", () => {
    const [entry] = parseOne({ message: { role: "assistant", content: "hi" } });
    expect(entry?.lineType).toBe(ClaudeTranscriptLineType.Assistant);
  });
});
