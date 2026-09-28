import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  ONBOARDING_TOUR_STORAGE_KEY,
  TOUR_VERSION,
} from "@/lib/constants/onboarding-tour";
import type { TourStep, TourTarget } from "@/lib/enums/onboarding";
import type { PersistedOnboardingTour } from "@/lib/types/onboarding";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkTourStepSeenInput = {
  userId: string;
  step: TourStep;
};

type OnboardingTourStore = PersistedOnboardingTour & {
  /** Tour targets on screen now, one entry per mounted anchor; never persisted. */
  mountedTargets: readonly TourTarget[];
  markSeen: (input: MarkTourStepSeenInput) => void;
  reset: () => void;
  registerTarget: (target: TourTarget) => void;
  unregisterTarget: (target: TourTarget) => void;
};

// /////////////////////////////////////////////
/* Store */
// /////////////////////////////////////////////

const EMPTY_TOUR_PROGRESS: PersistedOnboardingTour = {
  userId: null,
  seenSteps: [],
};

// Hydration is skipped so the server render and the first client render agree;
// the tour host rehydrates from localStorage once it has mounted.
/** Which guided-tour steps this browser has seen, and which tour targets are on screen. */
export const useOnboardingTourStore = create<OnboardingTourStore>()(
  persist(
    (set) => ({
      ...EMPTY_TOUR_PROGRESS,
      mountedTargets: [],
      markSeen: ({ userId, step }) =>
        set((state) => {
          const seenSteps = state.userId === userId ? state.seenSteps : [];
          return {
            userId,
            seenSteps: seenSteps.includes(step) ? seenSteps : [...seenSteps, step],
          };
        }),
      reset: () => set(EMPTY_TOUR_PROGRESS),
      registerTarget: (target) =>
        set((state) => ({ mountedTargets: [...state.mountedTargets, target] })),
      unregisterTarget: (target) =>
        set((state) => {
          const index = state.mountedTargets.indexOf(target);
          return index === -1
            ? state
            : { mountedTargets: state.mountedTargets.toSpliced(index, 1) };
        }),
    }),
    {
      name: ONBOARDING_TOUR_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      version: TOUR_VERSION,
      migrate: () => EMPTY_TOUR_PROGRESS,
      partialize: ({ userId, seenSteps }): PersistedOnboardingTour => ({
        userId,
        seenSteps,
      }),
      skipHydration: true,
    },
  ),
);
