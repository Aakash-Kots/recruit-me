import {
  AUTH_AUDIENCE_NEW_USER_ROUTES,
  AUTH_AUDIENCE_RETURNING_ROUTES,
} from "@/lib/constants/auth";
import { AppRoute } from "@/lib/enums/routes";
import type {
  AuthAudienceRouteInput,
  AuthDestinations,
} from "@/lib/types/auth";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A callback someone asked for (an invitation, a join link) outranks the
// audience, which only picks the landing spot when nothing was asked for.
/** Where sign-up sends a new and a returning account, from the callback and the chosen audience. */
export function resolveAuthDestinations({
  callbackPath,
  audience,
}: AuthAudienceRouteInput): AuthDestinations {
  if (callbackPath !== AppRoute.Dashboard) {
    return { newUserPath: callbackPath, returningPath: callbackPath };
  }

  return {
    newUserPath: AUTH_AUDIENCE_NEW_USER_ROUTES[audience],
    returningPath: AUTH_AUDIENCE_RETURNING_ROUTES[audience],
  };
}
