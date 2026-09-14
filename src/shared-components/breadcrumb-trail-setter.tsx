"use client";

import { useEffect } from "react";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";
import { useBreadcrumbStore } from "@/stores/breadcrumb-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BreadcrumbTrailSetterProps = {
  items: readonly BreadcrumbItem[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// React runs the old page's cleanup before the new page's effect, so a client
// navigation swaps trails in one commit instead of flashing the derived one.
/** Hands the shell header this page's crumbs after the root, clearing them on unmount. */
export function BreadcrumbTrailSetter({ items }: BreadcrumbTrailSetterProps) {
  const setTrail = useBreadcrumbStore((state) => state.setTrail);

  useEffect(() => {
    setTrail(items);
    return () => setTrail(null);
  }, [items, setTrail]);

  return null;
}
