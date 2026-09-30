import type { Part, ToolPart } from "@opencode-ai/sdk/v2";
import type { SessionMessage } from "../session-message.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssistantFixtureInput = {
  parts: Part[];
};

type ToolPartFixtureInput = {
  tool: string;
  status: Exclude<ToolPart["state"]["status"], "pending">;
  input: Record<string, unknown>;
  id?: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Only the fields the runner reads are filled in; the cast stands in for the rest.
/** A finished assistant message carrying `parts`. */
export function assistantFixture({ parts }: AssistantFixtureInput): SessionMessage {
  const info = { id: crypto.randomUUID(), role: "assistant", time: { created: 0, completed: 1 } };
  return { info, parts } as unknown as SessionMessage;
}

/** A user message with one text part. */
export function userFixture(text: string): SessionMessage {
  const info = { id: crypto.randomUUID(), role: "user", time: { created: 0 } };
  return { info, parts: [textPart(text)] } as unknown as SessionMessage;
}

/** A text part. */
export function textPart(text: string): Part {
  return { id: crypto.randomUUID(), type: "text", text } as unknown as Part;
}

/** A step-start part. */
export function stepStartPart(): Part {
  return { id: crypto.randomUUID(), type: "step-start" } as unknown as Part;
}

/** A completed read tool call on `filePath`. */
export function readPart(filePath: string): Part {
  return {
    id: crypto.randomUUID(),
    type: "tool",
    tool: "read",
    state: { status: "completed", input: { filePath }, output: "" },
  } as unknown as Part;
}

/** A step-finish part closing a model call that read `input` tokens and wrote `output`. */
export function stepFinishPart(input: number, output: number): Part {
  return {
    id: crypto.randomUUID(),
    type: "step-finish",
    reason: "tool-calls",
    cost: 0,
    tokens: { input, output, reasoning: 0, cache: { read: 0, write: 0 } },
  } as unknown as Part;
}

/** A tool call part in `status`, which took 250 ms once it ended. */
export function toolPart({ tool, status, input, id = crypto.randomUUID() }: ToolPartFixtureInput): Part {
  const time = status === "running" ? { start: 1_000 } : { start: 1_000, end: 1_250 };
  return {
    id,
    type: "tool",
    tool,
    state: {
      status,
      input,
      time,
      ...(status === "completed" ? { output: "secret file contents", title: "", metadata: {} } : {}),
      ...(status === "error" ? { error: "ENOENT" } : {}),
    },
  } as unknown as Part;
}

/** A retry part for a model call's `attempt`. */
export function retryPart(attempt: number): Part {
  return {
    id: crypto.randomUUID(),
    type: "retry",
    attempt,
    error: { name: "APIError", data: { message: "overloaded" } },
    time: { created: 0 },
  } as unknown as Part;
}
