import { buildSessionRecord } from "@/server/services/session-record/build-session-record";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildSessionRecordActivityInput = {
  sessionRecordId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Returns nothing: the record stays in Postgres, never in step history.
/** Freeze a claimed session record and its rule metrics. */
export async function executeBuildSessionRecordActivity(
  input: BuildSessionRecordActivityInput,
): Promise<void> {
  try {
    await buildSessionRecord(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
