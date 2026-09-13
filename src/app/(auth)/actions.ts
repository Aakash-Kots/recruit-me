"use server";
import { SignInLinkRequestOutcome } from "@/lib/enums/auth";
import {
  SignInLinkAccountNotFoundError,
  SignInLinkRateLimitError,
  SignInLinkUnavailableError,
} from "@/lib/errors/auth";
import { summarizeErrorForLog } from "@/lib/helpers/common/summarize-error-for-log";
import { signInLinkRequestSchema } from "@/lib/schemas";
import type { ActionResult } from "@/lib/types/api";
import { requestSignInLink } from "@/server/services/auth/request-sign-in-link";

// /////////////////////////////////////////////
/* Actions */
// /////////////////////////////////////////////

// Inline: createAuthenticatedAction requires a session and rethrows unknown errors.
/** Email a sign-in link from the login page, or report that no account uses the email. */
export const requestLoginSignInLink = async (
  rawInput: unknown,
): Promise<ActionResult<SignInLinkRequestOutcome>> => {
  const parsed = signInLinkRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? parsed.error.message,
      },
    };
  }

  try {
    await requestSignInLink(parsed.data);
    return { ok: true, data: SignInLinkRequestOutcome.Sent };
  } catch (error) {
    // Not a failure to the reader: the login page offers sign-up in its place.
    if (error instanceof SignInLinkAccountNotFoundError) {
      return { ok: true, data: SignInLinkRequestOutcome.AccountNotFound };
    }

    if (error instanceof SignInLinkRateLimitError) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }

    // The raw message can carry the email or the link, so neither is logged nor returned.
    console.error(
      "[auth] Sign-in link request failed",
      summarizeErrorForLog(error),
    );
    const unavailable = new SignInLinkUnavailableError();
    return {
      ok: false,
      error: { code: unavailable.code, message: unavailable.message },
    };
  }
};
