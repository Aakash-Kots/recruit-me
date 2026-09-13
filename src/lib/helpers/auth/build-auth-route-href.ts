import { CALLBACK_URL_SEARCH_PARAM } from "@/lib/constants/auth";
import { AppRoute } from "@/lib/enums/routes";
import type { BuildAuthRouteHrefInput } from "@/lib/types/auth";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** An auth route's href, carrying the callback path as a query param when it isn't the default. */
export function buildAuthRouteHref({
  route,
  callbackPath,
}: BuildAuthRouteHrefInput): string {
  return callbackPath === AppRoute.Dashboard
    ? route
    : `${route}?${CALLBACK_URL_SEARCH_PARAM}=${encodeURIComponent(callbackPath)}`;
}
