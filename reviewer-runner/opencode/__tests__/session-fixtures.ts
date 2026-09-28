import type { Part } from "@opencode-ai/sdk/v2";
import type { SessionMessage } from "../session-message.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssistantFixtureInput = {
  parts: Part[];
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
  return { type: "text", text } as unknown as Part;
}

/** A step-start part. */
export function stepStartPart(): Part {
  return { type: "step-start" } as unknown as Part;
}

/** A completed read tool call on `filePath`. */
export function readPart(filePath: string): Part {
  return {
    type: "tool",
    tool: "read",
    state: { status: "completed", input: { filePath }, output: "" },
  } as unknown as Part;
}
