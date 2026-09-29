import { create } from "zustand";
import type { PendingNavigation } from "@/lib/types/app-shell";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PendingNavigationStore = {
  pending: PendingNavigation | null;
  /** Destinations the mounted shell has a skeleton for; only these ever go pending. */
  skeletonPathnames: readonly string[];
  /** Record a client navigation to `href` as it starts; the current page and unpainted destinations are ignored. */
  begin: (href: string) => void;
  clear: () => void;
  setSkeletonPathnames: (pathnames: readonly string[]) => void;
};

// /////////////////////////////////////////////
/* Store */
// /////////////////////////////////////////////

// Only written from click handlers and effects, so `window` is always there.
/** The navigation the router is still resolving, so the shell can paint its destination before the server answers. */
export const usePendingNavigationStore = create<PendingNavigationStore>(
  (set) => ({
    pending: null,
    skeletonPathnames: [],
    begin: (href) =>
      set((state) => {
        const fromPathname = window.location.pathname;
        const pathname = new URL(href, window.location.href).pathname;
        const isPaintable =
          pathname !== fromPathname && state.skeletonPathnames.includes(pathname);
        return { pending: isPaintable ? { pathname, fromPathname } : null };
      }),
    clear: () => set({ pending: null }),
    setSkeletonPathnames: (skeletonPathnames) => set({ skeletonPathnames }),
  }),
);
