"use client";

import { usePathname } from "next/navigation";
import { usePendingNavigationStore } from "@/stores/pending-navigation-store";

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Checked against the live pathname, so the frame in which the router commits
// already reads null, before the shell's effect has cleared the store.
/** The pathname a navigation from the current page is heading to, or null when none is in flight. */
export function usePendingPathname(): string | null {
  const pathname = usePathname();
  const pending = usePendingNavigationStore((state) => state.pending);
  return pending !== null && pending.fromPathname === pathname
    ? pending.pathname
    : null;
}
