import {
  SandboxPurpose,
  SandboxTerminationReason,
} from "@/lib/enums/workbench";
import { terminateSandbox } from "@/server/services/workbench/terminate-sandbox";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TerminateFollowUpSandboxActivityInput = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Follow-up only: the work box was already killed by the freeze at submit.
/** Kill the assessment's follow-up box once its follow-up has closed. */
export async function executeTerminateFollowUpSandboxActivity({
  assessmentId,
}: TerminateFollowUpSandboxActivityInput): Promise<void> {
  try {
    await terminateSandbox({
      assessmentId,
      purpose: SandboxPurpose.FollowUp,
      reason: SandboxTerminationReason.FollowUpClosed,
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
