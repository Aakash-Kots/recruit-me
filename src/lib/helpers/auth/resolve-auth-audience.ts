import { AuthAudience } from "@/lib/enums/auth";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Narrow the sign-up page's `as` query value to an audience, or null when it names none. */
export function resolveAuthAudience(
  rawAudience: string | undefined,
): AuthAudience | null {
  // Narrowed by lookup rather than a cast, same idiom as resolveOAuthErrorMessage.
  return (
    Object.values(AuthAudience).find((audience) => audience === rawAudience) ??
    null
  );
}
