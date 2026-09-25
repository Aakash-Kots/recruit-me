import type { CopilotCloseCode } from "@/lib/enums/copilot";
import type { CopilotAccessTokenClaims } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The upgrade either yields trusted claims or the close code the socket should
// send, so the route never invents a code and never opens an unauthorized stream.
/** The outcome of authenticating a copilot socket upgrade. */
export type CopilotUpgradeAuthResult =
  | { ok: true; claims: CopilotAccessTokenClaims }
  | { ok: false; code: CopilotCloseCode };
