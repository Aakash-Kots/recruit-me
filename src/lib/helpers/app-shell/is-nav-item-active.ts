import { AppNavMatch } from "@/lib/enums/app-shell";
import type { AppNavItem } from "@/lib/types/app-shell";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A prefix owns itself and anything below it, but not a sibling that merely
// shares its characters (`/calls` is not active on `/callsheet`).
/** Whether a sidebar nav item is the one the current pathname belongs to. */
export function isNavItemActive(pathname: string, item: AppNavItem): boolean {
  if (item.match.type === AppNavMatch.Exact) return pathname === item.href;
  return item.match.prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}
