import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  AGENTIC_BASH_COMMAND_MAX_CHARS,
  AGENTIC_PROMPT_TEXT_MAX_CHARS,
} from "@/lib/constants/agentic-profile";
import {
  AgenticCondensedRecordKind,
  AgenticJsonValueType,
} from "@/lib/enums/agentic-profile";
import { ClaudeCompactTrigger } from "@/lib/enums/harness";
import { WorkbenchToolKind } from "@/lib/enums/workbench";
import { condenseClaudeTranscript } from "@/lib/helpers/agentic-profile/condense-claude-transcript";
import { condensedRecordSchema } from "@/lib/schemas";
import type { CondensedRecord } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FIXTURE_DIR = join(__dirname, "fixtures");
const HOME = "/home/dev";
const ROOT = "/home/dev/acme-app";
const FAKE_KEY = "sk-ant-api03-FAKEFAKEFAKEFAKEFAKEFAKE0123456789";

// Planted in the fixtures wherever raw content sits; none may survive.
const CANARIES = [
  "CANARY_TOOL_OUTPUT",
  "CANARY_TOOL_INPUT",
  "CANARY_EDIT_BODY",
  "CANARY_THINKING",
  "CANARY_CLAUDE_MD",
  "CANARY_FILE_ATTACHMENT",
  "CANARY_COMPACT_SUMMARY",
  "CANARY_IMAGE_DATA",
  "CANARY_LAST_PROMPT",
  FAKE_KEY,
];

const FIXTURES = readdirSync(FIXTURE_DIR).filter((name) => name.endsWith(".jsonl"));

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function readFixture(name: string): string {
  return readFileSync(join(FIXTURE_DIR, `${name}.jsonl`), "utf8");
}

function condense(chunk: string) {
  return condenseClaudeTranscript({ chunk, projectRoot: ROOT, homeDir: HOME });
}

function recordsOf(name: string): CondensedRecord[] {
  return condense(readFixture(name)).records;
}

function ofKind<TKind extends AgenticCondensedRecordKind>(
  records: readonly CondensedRecord[],
  kind: TKind,
): Extract<CondensedRecord, { kind: TKind }>[] {
  return records.filter(
    (record): record is Extract<CondensedRecord, { kind: TKind }> =>
      record.kind === kind,
  );
}

function toolDetails(records: readonly CondensedRecord[]) {
  return ofKind(records, AgenticCondensedRecordKind.ToolUse).map(
    (record) => record.detail,
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("condenseClaudeTranscript", () => {
  test.each(FIXTURES)("%s: no planted content survives, and every record parses", (file) => {
    const { records } = condense(readFileSync(join(FIXTURE_DIR, file), "utf8"));
    const serialized = JSON.stringify(records);
    expect(records.length).toBeGreaterThan(0);
    for (const canary of CANARIES) expect(serialized).not.toContain(canary);
    expect(serialized).not.toContain(`${HOME}/`);
    expect(serialized).not.toContain("<system_instruction>");
    for (const record of records) {
      expect(condensedRecordSchema.safeParse(record).success).toBe(true);
    }
  });

  test.each(FIXTURES)("%s: condensing at every line split equals condensing it whole", (file) => {
    const chunk = readFileSync(join(FIXTURE_DIR, file), "utf8");
    const whole = condense(chunk);
    const splits = [...chunk.matchAll(/\n/g)].map((match) => match.index + 1);
    for (const split of splits) {
      const head = condense(chunk.slice(0, split));
      const tail = condense(chunk.slice(split));
      expect([...head.records, ...tail.records]).toEqual(whole.records);
      expect(head.consumedBytes + tail.consumedBytes).toBe(whole.consumedBytes);
    }
  });

  test("is deterministic across runs", () => {
    const chunk = readFixture("plain-multi-turn");
    expect(condense(chunk)).toEqual(condense(chunk));
  });

  test("consumes only complete lines, counting UTF-8 bytes", () => {
    const chunk = readFixture("plain-multi-turn");
    const bytes = Buffer.from(chunk, "utf8");
    const firstNewline = bytes.indexOf(0x0a);
    const cut = firstNewline + 40;

    const head = condense(bytes.subarray(0, cut).toString("utf8"));
    expect(head.consumedBytes).toBe(firstNewline + 1);
    expect(head.consumedBytes).toBeGreaterThan(chunk.indexOf("\n") + 1);

    const rest = condense(bytes.subarray(head.consumedBytes).toString("utf8"));
    expect([...head.records, ...rest.records]).toEqual(condense(chunk).records);
    expect(head.consumedBytes + rest.consumedBytes).toBe(bytes.length);
  });

  test("keeps prompts, replies and tool calls as paths and counts", () => {
    const records = recordsOf("plain-multi-turn");
    expect(
      ofKind(records, AgenticCondensedRecordKind.UserPrompt).map((record) => record.text),
    ).toEqual(["Añade un endpoint de salud 🚀 to the server", "Now write a test for it"]);
    expect(ofKind(records, AgenticCondensedRecordKind.SessionMeta)[0]).toMatchObject({
      version: "2.1.263",
      gitBranch: "main",
      cwd: ".",
      isSidechain: false,
      entrypoint: "cli",
    });
    expect(toolDetails(records)).toEqual([
      {
        toolKind: WorkbenchToolKind.FileRead,
        path: "server/index.ts",
        sensitive: false,
        offset: 10,
        limit: 50,
      },
      {
        toolKind: WorkbenchToolKind.FileEdit,
        path: "server/index.ts",
        sensitive: false,
        oldLines: 3,
        newLines: 2,
      },
      {
        toolKind: WorkbenchToolKind.Bash,
        command: "cd ~/acme-app && bun test",
        truncated: false,
        description: "Run the tests",
      },
      {
        toolKind: WorkbenchToolKind.Search,
        pattern: "healthz",
        path: "server",
        sensitive: false,
      },
      {
        toolKind: WorkbenchToolKind.Other,
        inputShape: {
          url: AgenticJsonValueType.String,
          prompt: AgenticJsonValueType.String,
        },
      },
    ]);
    expect(ofKind(records, AgenticCondensedRecordKind.ToolResult)).toHaveLength(5);
    expect(ofKind(records, AgenticCondensedRecordKind.ToolResult)[2]).toMatchObject({
      toolUseId: "t-3",
      isError: true,
    });
    expect(ofKind(records, AgenticCondensedRecordKind.SessionTitle)[0]?.title).toBe(
      "Add health check endpoint",
    );
  });

  test("redacts secrets, anchors home paths and hides credential files", () => {
    const records = recordsOf("env-edit");
    const [prompt] = ofKind(records, AgenticCondensedRecordKind.UserPrompt);
    expect(prompt?.text).toBe("Rotate the key to [redacted] in the env file");
    expect(toolDetails(records)).toEqual([
      {
        toolKind: WorkbenchToolKind.FileEdit,
        path: ".env.local",
        sensitive: true,
        oldLines: 1,
        newLines: 1,
      },
      {
        toolKind: WorkbenchToolKind.Bash,
        command: "export ANTHROPIC_API_KEY=[redacted] && cd ~/other-repo && bun run build",
        truncated: false,
        description: "Build the other repo",
      },
      {
        toolKind: WorkbenchToolKind.FileWrite,
        path: "~/notes/todo.md",
        sensitive: false,
        lineCount: 3,
      },
    ]);
  });

  test("keeps thinking as a character count, and strips reminders a reply echoes", () => {
    const records = recordsOf("thinking");
    expect(ofKind(records, AgenticCondensedRecordKind.Thinking)).toMatchObject([
      { chars: "CANARY_THINKING the key includes a timestamp".length },
    ]);
    expect(ofKind(records, AgenticCondensedRecordKind.AssistantText)).toMatchObject([
      { text: "The cache key includes a timestamp." },
    ]);
  });

  test("records a compaction and drops its summary", () => {
    const records = recordsOf("auto-compaction");
    expect(ofKind(records, AgenticCondensedRecordKind.Compaction)).toMatchObject([
      { trigger: ClaudeCompactTrigger.Auto, preTokens: 167674 },
    ]);
    expect(
      ofKind(records, AgenticCondensedRecordKind.UserPrompt).map((record) => record.text),
    ).toEqual(["Keep going with the refactor", "Now finish the migration"]);
  });

  test("records retried and terminal API errors without their bodies", () => {
    const records = recordsOf("api-error-retry");
    expect(ofKind(records, AgenticCondensedRecordKind.ApiError)).toMatchObject([
      { terminal: false, httpStatus: 529, retryAttempt: 1, maxRetries: 10 },
      { terminal: false, connectionCode: "ECONNRESET", retryAttempt: 2 },
      { terminal: true, errorType: "server_error" },
    ]);
    expect(ofKind(records, AgenticCondensedRecordKind.Usage)).toHaveLength(0);
    expect(ofKind(records, AgenticCondensedRecordKind.AssistantText)).toHaveLength(0);
  });

  test("counts pasted images and strips injected instructions from the prompt", () => {
    const prompts = ofKind(recordsOf("image-paste"), AgenticCondensedRecordKind.UserPrompt);
    expect(prompts).toMatchObject([
      { text: "Why is this button misaligned?", imageCount: 1 },
      { text: "", imageCount: 1 },
    ]);
  });

  test("keeps slash commands, queued prompts and interrupts, and drops injected lines", () => {
    const records = recordsOf("queued-and-slash-commands");
    expect(ofKind(records, AgenticCondensedRecordKind.UserPrompt)).toMatchObject([
      { slashCommand: "/review", text: "PR 42", queued: false },
      { slashCommand: null, text: "also update the changelog", queued: true },
      { slashCommand: "/clear", text: "", queued: false },
    ]);
    expect(ofKind(records, AgenticCondensedRecordKind.SessionMeta)).toHaveLength(3);
    expect(ofKind(records, AgenticCondensedRecordKind.UserInterrupt)).toMatchObject([
      { duringToolUse: true },
      { duringToolUse: false },
    ]);
  });

  test("marks sub-agent lines as a sidechain with their agent id", () => {
    const [meta] = ofKind(recordsOf("subagent-agent"), AgenticCondensedRecordKind.SessionMeta);
    expect(meta).toMatchObject({ isSidechain: true, agentId: "a1b2c3" });
    expect(toolDetails(recordsOf("subagent-parent"))).toEqual([
      {
        toolKind: WorkbenchToolKind.Other,
        inputShape: {
          description: AgenticJsonValueType.String,
          prompt: AgenticJsonValueType.String,
          subagent_type: AgenticJsonValueType.String,
        },
      },
    ]);
  });

  test("repeats a message's usage on each of its block lines under one message id", () => {
    const usage = ofKind(recordsOf("multi-block-usage"), AgenticCondensedRecordKind.Usage);
    expect(usage).toHaveLength(3);
    expect(new Set(usage.map((record) => record.messageId))).toEqual(new Set(["msg-1"]));
    expect(usage[0]).toMatchObject({
      requestId: "req-msg-1",
      model: "claude-opus-5-5",
      inputTokens: 10,
      outputTokens: 20,
      cacheReadInputTokens: 300,
      cacheCreationInputTokens: 40,
    });
  });

  test("caps long prompts and commands and flags them", () => {
    const line = (content: unknown) =>
      `${JSON.stringify({ type: "user", message: { role: "user", content } })}\n`;
    const bash = JSON.stringify({
      type: "assistant",
      message: {
        role: "assistant",
        content: [
          { type: "tool_use", id: "t", name: "Bash", input: { command: "x".repeat(5_000) } },
        ],
      },
    });
    const { records } = condense(`${line("y".repeat(30_000))}${bash}\n`);
    expect(ofKind(records, AgenticCondensedRecordKind.UserPrompt)[0]).toMatchObject({
      chars: 30_000,
      truncated: true,
    });
    expect(
      ofKind(records, AgenticCondensedRecordKind.UserPrompt)[0]?.text,
    ).toHaveLength(AGENTIC_PROMPT_TEXT_MAX_CHARS);
    expect(toolDetails(records)[0]).toMatchObject({
      command: "x".repeat(AGENTIC_BASH_COMMAND_MAX_CHARS),
      truncated: true,
    });
  });

  test("skips unknown line types and bad JSON without throwing", () => {
    const { records, consumedBytes } = condense(
      `{not json\n${JSON.stringify({ type: "atis-latch", value: 1 })}\n`,
    );
    expect(records).toEqual([]);
    expect(consumedBytes).toBeGreaterThan(0);
  });

  test("the schema rejects a record carrying tool output or an edit body", () => {
    const records = recordsOf("plain-multi-turn");
    const [toolResult] = ofKind(records, AgenticCondensedRecordKind.ToolResult);
    const edit = ofKind(records, AgenticCondensedRecordKind.ToolUse).find(
      (record) => record.detail.toolKind === WorkbenchToolKind.FileEdit,
    );
    expect(condensedRecordSchema.safeParse({ ...toolResult, output: "leak" }).success).toBe(
      false,
    );
    expect(
      condensedRecordSchema.safeParse({
        ...edit,
        detail: { ...edit?.detail, oldText: "leak" },
      }).success,
    ).toBe(false);
  });
});
