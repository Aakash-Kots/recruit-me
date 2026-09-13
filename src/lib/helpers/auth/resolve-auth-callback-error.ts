import { MAGIC_LINK_CALLBACK_ERROR_MESSAGES } from "@/lib/constants/auth";
import { AuthTerminalMode, MagicLinkCallbackError } from "@/lib/enums/auth";
import { resolveOAuthErrorMessage } from "@/lib/helpers/auth/resolve-oauth-error-message";
import type {
  AuthCallbackError,
  ResolveAuthCallbackErrorInput,
} from "@/lib/types/auth";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Turns a route's `error` query value into display copy and which flow should resume. */
export function resolveAuthCallbackError({
  rawErrorCode,
  routeMode,
}: ResolveAuthCallbackErrorInput): AuthCallbackError | null {
  // Narrowed by lookup rather than a cast, same idiom as resolveOAuthErrorMessage.
  const magicLinkCode = Object.values(MagicLinkCallbackError).find(
    (code) => code === rawErrorCode,
  );
  if (magicLinkCode !== undefined) {
    return {
      message: MAGIC_LINK_CALLBACK_ERROR_MESSAGES[magicLinkCode],
      resumeMode: AuthTerminalMode.SignInLink,
    };
  }

  const message = resolveOAuthErrorMessage(rawErrorCode);
  return message === null ? null : { message, resumeMode: routeMode };
}
