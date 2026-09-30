import { create } from "zustand";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GuidedTourStore = {
  /** The tour driving the page now, or null when none is. */
  runningTourId: string | null;
  /** Takes the one tour slot; false while another tour holds it. */
  tryClaim: (tourId: string) => boolean;
  release: (tourId: string) => void;
};

// /////////////////////////////////////////////
/* Store */
// /////////////////////////////////////////////

// driver.js renders into fixed DOM ids, so two tours at once would fight over
// one popover; a tour that loses the claim starts when the slot frees.
/** Which guided tour holds the page, so only one runs at a time. */
export const useGuidedTourStore = create<GuidedTourStore>((set, get) => ({
  runningTourId: null,
  tryClaim: (tourId) => {
    const { runningTourId } = get();
    if (runningTourId !== null && runningTourId !== tourId) return false;
    set({ runningTourId: tourId });
    return true;
  },
  release: (tourId) =>
    set((state) =>
      state.runningTourId === tourId ? { runningTourId: null } : state,
    ),
}));
