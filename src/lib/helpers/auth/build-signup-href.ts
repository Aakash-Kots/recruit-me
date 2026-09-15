import { AUTH_AUDIENCE_SEARCH_PARAM } from "@/lib/constants/auth";
import { AppRoute } from "@/lib/enums/routes";
import { buildAuthRouteHref } from "@/lib/helpers/auth/build-auth-route-href";
import type { AuthAudienceRouteInput } from "@/lib/types/auth";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The sign-up href with the audience preselected, carrying the callback path when it isn't the default. */
export function buildSignupHref({
  callbackPath,
  audience,
}: AuthAudienceRouteInput): string {
  const href = buildAuthRouteHref({ route: AppRoute.Signup, callbackPath });
  const separator = href.includes("?") ? "&" : "?";

  return `${href}${separator}${AUTH_AUDIENCE_SEARCH_PARAM}=${audience}`;
}
