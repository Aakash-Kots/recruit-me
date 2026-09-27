"use client";

import { useRefreshAtInstant } from "@/hooks/use-refresh-at-instant";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RefreshAtInstantProps = {
  /** When the server's answer is next due to change; null renders an inert mount. */
  instant: Date | null;
  serverNow: Date;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A component rather than only the hook so server components can mount it.
/** Refreshes the page once the server's clock passes `instant`; renders nothing. */
export function RefreshAtInstant({ instant, serverNow }: RefreshAtInstantProps) {
  useRefreshAtInstant({ instant, serverNow });
  return null;
}
