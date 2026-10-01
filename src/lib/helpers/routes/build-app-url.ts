import { env } from "@/env";
import type { AppRoute } from "@/lib/enums/routes";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The landing ships as a static export on the apex domain while the app runs
// on its own subdomain, so a relative link from the landing would 404.
/** Absolute URL of an app route on the app's own origin, for links from the landing. */
export function buildAppUrl(route: AppRoute): string {
  return new URL(route, env.NEXT_PUBLIC_APP_URL).toString();
}
