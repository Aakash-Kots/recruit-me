import { AppRoute } from "@/lib/enums/routes";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A path-only strict subset of Better Auth's relative-path rule, so the value
// survives being nested inside errorCallbackURL; no "%" means no decode step
// can change what it points to.
const SAFE_CALLBACK_PATH_PATTERN = /^\/(?![/\\])[\w\-.+/@]*$/;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Returns a callback path only if it is a safe, same-origin, non-auth destination. */
export function resolveSafeCallbackPath(
  rawCallbackPath: string | undefined,
): string {
  const isSafe =
    rawCallbackPath !== undefined &&
    SAFE_CALLBACK_PATH_PATTERN.test(rawCallbackPath) &&
    rawCallbackPath !== AppRoute.Login &&
    rawCallbackPath !== AppRoute.Signup;

  return isSafe ? rawCallbackPath : AppRoute.Dashboard;
}
