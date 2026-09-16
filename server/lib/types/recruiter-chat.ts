import type { RecruiterChatCloseCode } from "@/lib/enums/recruiter-chat";
import type { AssessmentChatAccessTokenClaims } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The upgrade either yields trusted claims or the close code the socket should
// send, so the route never invents a code and never opens an unauthorized stream.
/** The outcome of authenticating a chat socket upgrade. */
export type ChatUpgradeAuthResult =
  | { ok: true; claims: AssessmentChatAccessTokenClaims }
  | { ok: false; code: RecruiterChatCloseCode };
