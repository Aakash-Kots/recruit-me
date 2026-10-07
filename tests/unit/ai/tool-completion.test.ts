import { APIUserAbortError } from "openai";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod/v4";
import { TOOL_INVALID_ARGUMENTS_PREFIX } from "@/lib/constants/ai";
import { LlmCallStage, ToolCompletionEventKind } from "@/lib/enums/ai";
import { NotFoundError } from "@/lib/errors/common";
import { defineTool } from "@/lib/helpers/copilot/define-tool";
import type { ToolCompletionEvent, ToolCompletionInput } from "@/lib/types/ai";

const { create, recordLlmUsage } = vi.hoisted(() => ({
  create: vi.fn(),
  recordLlmUsage: vi.fn(),
}));

vi.mock("@/server/ai/openrouter", () => ({
  openrouter: { chat: { completions: { create } } },
}));

vi.mock("@/server/observability/record-llm-usage", () => ({ recordLlmUsage }));

const { runToolCompletion } = await import("@/server/ai/tool-completion");

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

enum TestToolName {
  LookupCommit = "lookup_commit",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LookupCommitInput = {
  sha: string;
};

// The slice of a request body the assertions read back from the mock.
type RecordedMessage = {
  role: string;
  content: unknown;
};

type RecordedBody = {
  messages: RecordedMessage[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Shaped as the OpenAI SDK streams a chunk: one choice carrying a delta.
function chunk(delta: object): unknown {
  return { model: "test/model", choices: [{ delta }] };
}

async function* streamOf(chunks: unknown[]): AsyncGenerator<unknown> {
  yield* chunks;
}

/** Round one calls the tool with `rawArguments`; round two answers in prose. */
function scriptRounds(rawArguments: string): void {
  create
    .mockResolvedValueOnce(
      streamOf([
        chunk({
          tool_calls: [
            {
              index: 0,
              id: "call_a",
              function: {
                name: TestToolName.LookupCommit,
                arguments: rawArguments,
              },
            },
          ],
        }),
      ]),
    )
    .mockResolvedValueOnce(streamOf([chunk({ content: "Answered." })]));
}

function buildInput(
  execute: (input: LookupCommitInput) => Promise<unknown>,
): ToolCompletionInput<TestToolName> {
  return {
    models: ["test/model"],
    messages: [{ role: "user", content: "what is commit abc?" }],
    tools: [
      defineTool({
        name: TestToolName.LookupCommit,
        description: "Look up one commit by sha.",
        inputSchema: z.object({ sha: z.string() }),
        execute,
      }),
    ],
    stage: LlmCallStage.Copilot,
    maxToolTurns: 3,
    toolResultMaxChars: 10_000,
    timeoutMs: 1_000,
    signal: new AbortController().signal,
  };
}

async function collect(
  input: ToolCompletionInput<TestToolName>,
): Promise<ToolCompletionEvent<TestToolName>[]> {
  const events: ToolCompletionEvent<TestToolName>[] = [];
  for await (const event of runToolCompletion(input)) events.push(event);
  return events;
}

function resultOf(
  events: ToolCompletionEvent<TestToolName>[],
): Extract<
  ToolCompletionEvent<TestToolName>,
  { kind: ToolCompletionEventKind.ToolResult }
> {
  const found = events.find(
    (event) => event.kind === ToolCompletionEventKind.ToolResult,
  );
  if (found?.kind !== ToolCompletionEventKind.ToolResult) {
    throw new Error("expected a tool_result event");
  }
  return found;
}

function callOf(
  events: ToolCompletionEvent<TestToolName>[],
): Extract<
  ToolCompletionEvent<TestToolName>,
  { kind: ToolCompletionEventKind.ToolCall }
> {
  const found = events.find(
    (event) => event.kind === ToolCompletionEventKind.ToolCall,
  );
  if (found?.kind !== ToolCompletionEventKind.ToolCall) {
    throw new Error("expected a tool_call event");
  }
  return found;
}

/** The tool message the model was shown in round two. */
function secondRoundToolContent(): unknown {
  const body = create.mock.calls[1]?.[0] as RecordedBody | undefined;
  const last = body?.messages.at(-1);
  expect(last?.role).toBe("tool");
  return last?.content;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("runToolCompletion", () => {
  beforeEach(() => {
    create.mockReset();
    recordLlmUsage.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  test("a successful call yields its result, wrapped for the model", async () => {
    scriptRounds('{"sha":"abc"}');

    const events = await collect(buildInput(async () => ({ sha: "abc" })));

    const result = resultOf(events);
    expect(result.isError).toBe(false);
    expect(result.result).toBe('{"sha":"abc"}');
    expect(events.at(-1)?.kind).toBe(ToolCompletionEventKind.Done);
    expect(secondRoundToolContent()).toContain("UNTRUSTED DATA");
  });

  test("an AppError becomes an error result the model can correct from", async () => {
    scriptRounds('{"sha":"zzz"}');

    const events = await collect(
      buildInput(async () => {
        throw new NotFoundError("No such commit");
      }),
    );

    const result = resultOf(events);
    const expected = JSON.stringify({
      error: { code: new NotFoundError().code, message: "No such commit" },
    });
    expect(result.isError).toBe(true);
    expect(result.result).toBe(expected);
    expect(events.at(-1)?.kind).toBe(ToolCompletionEventKind.Done);
    expect(secondRoundToolContent()).toBe(expected);
  });

  test("any other throw is a bug and fails the turn", async () => {
    scriptRounds('{"sha":"abc"}');

    const events = await collect(
      buildInput(async () => {
        throw new TypeError("cannot read properties of undefined");
      }),
    );

    expect(events.at(-1)?.kind).toBe(ToolCompletionEventKind.Failed);
    expect(create).toHaveBeenCalledTimes(1);
  });

  test("a caller-side abort inside a tool propagates untouched", async () => {
    scriptRounds('{"sha":"abc"}');

    await expect(
      collect(
        buildInput(async () => {
          throw new APIUserAbortError();
        }),
      ),
    ).rejects.toBeInstanceOf(APIUserAbortError);
  });

  test("unparseable arguments surface the raw string and an error result", async () => {
    scriptRounds('{"sha":');
    const execute = vi.fn(async () => ({}));

    const events = await collect(buildInput(execute));

    expect(callOf(events).args).toBe('{"sha":');
    expect(resultOf(events).isError).toBe(true);
    expect(execute).not.toHaveBeenCalled();
    expect(secondRoundToolContent()).toBe(resultOf(events).result);
  });

  test("arguments that fail the schema surface the parsed value and an error result", async () => {
    scriptRounds('{"sha":42}');
    const execute = vi.fn(async () => ({}));

    const events = await collect(buildInput(execute));

    expect(callOf(events).args).toEqual({ sha: 42 });
    const result = resultOf(events);
    expect(result.isError).toBe(true);
    expect(result.result.startsWith(TOOL_INVALID_ARGUMENTS_PREFIX)).toBe(true);
    expect(execute).not.toHaveBeenCalled();
  });
});
