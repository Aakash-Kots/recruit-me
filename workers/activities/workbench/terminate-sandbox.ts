import {
  SandboxPurpose,
  type SandboxTerminationReason,
} from "@/lib/enums/workbench";
import { terminateSandbox } from "@/server/services/workbench/terminate-sandbox";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TerminateSandboxActivityInput = {
  assessmentId: string;
  reason: SandboxTerminationReason;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The service no-ops when the assessment never had a sandbox, so a local
// assessment's freeze runs this step and does nothing. Work only: a replayed
// freeze must never reach a follow-up box.
/** Kill the assessment's sandbox as its work is frozen. */
export async function executeTerminateSandboxActivity({
  assessmentId,
  reason,
}: TerminateSandboxActivityInput): Promise<void> {
  try {
    await terminateSandbox({
      assessmentId,
      purpose: SandboxPurpose.Work,
      reason,
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
