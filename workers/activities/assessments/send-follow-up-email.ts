import { AssessmentFollowUpEmailOutcome } from "@/lib/enums/assessment-follow-ups";
import { AssessmentRecipientNotFoundError } from "@/lib/errors/assessments";
import {
  EmailNotConfiguredError,
  EmailRenderError,
  EmailSendRejectedError,
} from "@/lib/errors/email";
import type { FollowUpEmailTemplateKind } from "@/lib/types/email";
import { sendFollowUpEmail } from "@/server/services/assessment-follow-ups/send-follow-up-email";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SendFollowUpEmailActivityInput = {
  assessmentId: string;
  kind: FollowUpEmailTemplateKind;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// A failure no retry fixes is logged and swallowed: an email that cannot be
// delivered must never fail the run and leave the follow-up unexpired.
/** Email a candidate about their open follow-up, reporting whether it went out. */
export async function executeSendFollowUpEmailActivity({
  assessmentId,
  kind,
}: SendFollowUpEmailActivityInput): Promise<AssessmentFollowUpEmailOutcome> {
  try {
    return await sendFollowUpEmail({ assessmentId, kind });
  } catch (error) {
    if (
      error instanceof AssessmentRecipientNotFoundError ||
      error instanceof EmailNotConfiguredError ||
      error instanceof EmailRenderError ||
      error instanceof EmailSendRejectedError
    ) {
      console.error(
        `[assessments-run-follow-up-window] could not email assessment ${assessmentId}: ${error.message}`,
      );
      return AssessmentFollowUpEmailOutcome.Undeliverable;
    }
    throw toInngestError(error);
  }
}
