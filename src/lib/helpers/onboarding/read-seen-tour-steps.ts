import { TourStep } from "@/lib/enums/onboarding";
import type { ReadSeenTourStepsInput } from "@/lib/types/onboarding";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Narrowed by lookup rather than cast, so a key left behind by a deleted step
// is dropped instead of masquerading as the enum.
/** The tour steps this user has seen in this browser; another account's progress counts as none. */
export function readSeenTourSteps({
  persisted,
  userId,
}: ReadSeenTourStepsInput): TourStep[] {
  if (persisted.userId !== userId) return [];
  return Object.values(TourStep).filter((step) =>
    persisted.seenSteps.includes(step),
  );
}
