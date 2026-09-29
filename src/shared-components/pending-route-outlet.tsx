"use client";

import type { ReactNode } from "react";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { usePendingPathname } from "@/hooks/use-pending-pathname";
import { PENDING_NAVIGATION_TIMEOUT_MS } from "@/lib/constants/app-shell";
import type { RouteSkeletons } from "@/lib/types/app-shell";
import { usePendingNavigationStore } from "@/stores/pending-navigation-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PendingRouteOutletProps = {
  skeletons: RouteSkeletons;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Next paints `loading.tsx` instantly only once prefetched, and dev never
// prefetches. The old page unmounts: hidden, it would still style the shell via `:has()`.
/** The shell's page slot: swaps to the destination's skeleton the moment a navigation starts. */
export function PendingRouteOutlet({ skeletons, children }: PendingRouteOutletProps) {
  const pathname = usePathname();
  const pendingPathname = usePendingPathname();
  const clear = usePendingNavigationStore((state) => state.clear);
  const setSkeletonPathnames = usePendingNavigationStore(
    (state) => state.setSkeletonPathnames,
  );

  useEffect(() => {
    setSkeletonPathnames(Object.keys(skeletons));
  }, [skeletons, setSkeletonPathnames]);

  useEffect(() => {
    clear();
  }, [pathname, clear]);

  useEffect(() => {
    if (pendingPathname === null) return;
    const timeout = window.setTimeout(clear, PENDING_NAVIGATION_TIMEOUT_MS);
    return () => window.clearTimeout(timeout);
  }, [pendingPathname, clear]);

  const skeleton = pendingPathname === null ? undefined : skeletons[pendingPathname];
  return skeleton ?? children;
}
