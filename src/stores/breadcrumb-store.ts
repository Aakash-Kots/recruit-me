import { create } from "zustand";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BreadcrumbStore = {
  trail: readonly BreadcrumbItem[] | null;
  setTrail: (trail: readonly BreadcrumbItem[] | null) => void;
};

// /////////////////////////////////////////////
/* Store */
// /////////////////////////////////////////////

// Written only from effects, so the server render always shows the trail the
// shell derives from the pathname.
/** Crumbs the current page supplied for the shell header, or null to derive them. */
export const useBreadcrumbStore = create<BreadcrumbStore>((set) => ({
  trail: null,
  setTrail: (trail) => set({ trail }),
}));
