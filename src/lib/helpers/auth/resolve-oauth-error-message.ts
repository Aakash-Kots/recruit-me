import {
  AUTH_FALLBACK_ERROR_MESSAGE,
  OAUTH_CALLBACK_ERROR_MESSAGES,
} from "@/lib/constants/auth";
import { OAuthCallbackError } from "@/lib/enums/auth";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Turn the `error` query value from an OAuth redirect into display copy. */
export function resolveOAuthErrorMessage(
  rawErrorCode: string | undefined,
): string | null {
  if (!rawErrorCode) return null;

  // Narrowed by lookup rather than a cast: a bare string is not assignable to a
  // string enum, and `as` would hide a code Better Auth renamed.
  const knownCode = Object.values(OAuthCallbackError).find(
    (code) => code === rawErrorCode,
  );

  return knownCode
    ? OAUTH_CALLBACK_ERROR_MESSAGES[knownCode]
    : AUTH_FALLBACK_ERROR_MESSAGE;
}
