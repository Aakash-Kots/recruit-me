"use client";

import { useSyncExternalStore } from "react";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Tailwind's `lg` breakpoint, where a page has room for a side column.
const WIDE_LAYOUT_QUERY = "(min-width: 1024px)";

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

function subscribeToWideLayout(onChange: () => void): () => void {
  const query = window.matchMedia(WIDE_LAYOUT_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

// The server assumes wide, so a narrow-only overlay never flashes open while hydrating.
/** Whether the viewport is at least Tailwind's `lg` width, tracked live. */
export function useIsWideLayout(): boolean {
  return useSyncExternalStore(
    subscribeToWideLayout,
    () => window.matchMedia(WIDE_LAYOUT_QUERY).matches,
    () => true,
  );
}
