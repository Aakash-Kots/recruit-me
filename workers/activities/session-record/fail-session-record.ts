import { failSessionRecord } from "@/server/services/session-record/fail-session-record";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FailSessionRecordActivityInput = {
  assessmentId: string;
  headSha: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Mark the build of an attempt's session record failed. */
export async function executeFailSessionRecordActivity(
  input: FailSessionRecordActivityInput,
): Promise<void> {
  try {
    await failSessionRecord(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
