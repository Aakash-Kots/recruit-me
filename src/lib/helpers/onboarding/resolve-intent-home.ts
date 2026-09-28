import { INTENT_HOME_ROUTES } from "@/lib/constants/onboarding";
import { AppRoute } from "@/lib/enums/routes";
import type { ResolveIntentHomeInput } from "@/lib/types/onboarding";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Neither names a real destination: /welcome is the no-callback default, and
// /dashboard was that default before intent existed.
const INTENT_NEUTRAL_CALLBACK_PATHS: readonly string[] = [
  AppRoute.Welcome,
  AppRoute.Dashboard,
];

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Where an account with this intent goes: the callback it asked for, else the intent's home. */
export function resolveIntentHome({
  intent,
  callbackPath,
}: ResolveIntentHomeInput): string {
  return INTENT_NEUTRAL_CALLBACK_PATHS.includes(callbackPath)
    ? INTENT_HOME_ROUTES[intent]
    : callbackPath;
}
