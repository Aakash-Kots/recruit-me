import type { Message, Part } from "@opencode-ai/sdk/v2";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One message of an OpenCode session with its parts, as `session.messages` lists them. */
export type SessionMessage = {
  info: Message;
  parts: Part[];
};
