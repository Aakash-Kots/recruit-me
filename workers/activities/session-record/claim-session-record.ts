import type { SessionRecordClaim } from "@/lib/types/session-record";
import { claimSessionRecord } from "@/server/services/session-record/claim-session-record";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClaimSessionRecordActivityInput = {
  assessmentId: string;
  headSha: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Claim the session record for an attempt's submitted head, or find the ready one. */
export async function executeClaimSessionRecordActivity(
  input: ClaimSessionRecordActivityInput,
): Promise<SessionRecordClaim | null> {
  try {
    return await claimSessionRecord(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
