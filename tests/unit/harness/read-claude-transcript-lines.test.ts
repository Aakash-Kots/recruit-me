import { describe, expect, test } from "vitest";
import {
  ClaudeCompactTrigger,
  ClaudeQueuedCommandMode,
  ClaudeTranscriptAttachmentType,
  ClaudeTranscriptBlockType,
  ClaudeTranscriptLineType,
  ClaudeTranscriptSystemSubtype,
} from "@/lib/enums/harness";
import { readClaudeTranscriptLines } from "@/lib/helpers/harness/read-claude-transcript-lines";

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
  test("keeps the line context, including the version", () => {
    const [entry] = parseOne({
      type: "user",
      version: "2.1.263",
      timestamp: "2026-09-29T10:00:00.000Z",
      uuid: "u-1",
      parentUuid: null,
      cwd: "/home/dev/repo",
      gitBranch: "main",
      entrypoint: "cli",
      isSidechain: true,
      agentId: "a-1",
      message: { role: "user", content: "hello" },
    });
    expect(entry).toMatchObject({
      lineType: ClaudeTranscriptLineType.User,
      version: "2.1.263",
      timestamp: "2026-09-29T10:00:00.000Z",
      uuid: "u-1",
      parentUuid: null,
      cwd: "/home/dev/repo",
      gitBranch: "main",
      entrypoint: "cli",
      isSidechain: true,
      agentId: "a-1",
      blocks: [{ blockType: ClaudeTranscriptBlockType.Text, text: "hello" }],
      isHumanOrigin: true,
    });
  });

  test("reads tool results as sizes and marks injected and interrupted lines", () => {
    const [entry] = parseOne({
      type: "user",
      origin: { kind: "task-notification" },
      toolUseResult: { interrupted: true },
      message: {
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: "t-1", is_error: true, content: "héllo" },
        ],
      },
    });
    expect(entry).toMatchObject({
      isHumanOrigin: false,
      isToolInterrupted: true,
      blocks: [
        {
          blockType: ClaudeTranscriptBlockType.ToolResult,
          toolUseId: "t-1",
          isError: true,
          outputBytes: 6,
        },
      ],
    });
  });

  test("reads an assistant line's blocks, message id and usage", () => {
    const [entry] = parseOne({
      type: "assistant",
      requestId: "req-1",
      message: {
        id: "msg-1",
        role: "assistant",
        model: "claude-opus-5-5",
        content: [
          { type: "thinking", thinking: "abcd" },
          { type: "tool_use", id: "t-1", name: "Bash", input: { command: "ls" } },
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
          input: { command: "ls" },
        },
      ],
    });
  });

  test("reads compaction and api-error system lines", () => {
    const entries = readClaudeTranscriptLines({
      lines: [
        JSON.stringify({
          type: "system",
          subtype: "compact_boundary",
          compactMetadata: { trigger: "auto", preTokens: 167674 },
        }),
        JSON.stringify({
          type: "system",
          subtype: "api_error",
          error: { status: 529, connection: { code: "ECONNRESET" } },
          retryAttempt: 2,
          maxRetries: 10,
        }),
        JSON.stringify({ type: "system", subtype: "stop_hook_summary" }),
      ],
    });
    expect(entries).toMatchObject([
      {
        subtype: ClaudeTranscriptSystemSubtype.CompactBoundary,
        trigger: ClaudeCompactTrigger.Auto,
        preCompactTokens: 167674,
      },
      {
        subtype: ClaudeTranscriptSystemSubtype.ApiError,
        httpStatus: 529,
        connectionCode: "ECONNRESET",
        retryAttempt: 2,
        maxRetries: 10,
      },
    ]);
  });

  test("keeps queued commands and titles, and skips every other attachment", () => {
    const entries = readClaudeTranscriptLines({
      lines: [
        JSON.stringify({
          type: "attachment",
          attachment: { type: "queued_command", prompt: "also fix the test", commandMode: "prompt" },
        }),
        JSON.stringify({
          type: "attachment",
          attachment: { type: "nested_memory", content: "CLAUDE.md body" },
        }),
        JSON.stringify({ type: "ai-title", aiTitle: "Fix the login bug" }),
      ],
    });
    expect(entries).toMatchObject([
      {
        lineType: ClaudeTranscriptLineType.Attachment,
        attachmentType: ClaudeTranscriptAttachmentType.QueuedCommand,
        commandMode: ClaudeQueuedCommandMode.Prompt,
        blocks: [{ blockType: ClaudeTranscriptBlockType.Text, text: "also fix the test" }],
      },
      { lineType: ClaudeTranscriptLineType.AiTitle, title: "Fix the login bug" },
    ]);
  });

  test("skips blank lines, bad JSON and unknown line types without throwing", () => {
    const entries = readClaudeTranscriptLines({
      lines: [
        "",
        "{not json",
        JSON.stringify({ type: "last-prompt", lastPrompt: "secret prompt" }),
        JSON.stringify({ type: "mode", mode: "plan" }),
        JSON.stringify("a bare string"),
        JSON.stringify({ type: "assistant", message: { role: "assistant", content: "ok" } }),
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
