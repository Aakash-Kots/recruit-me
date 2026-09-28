import { NavVisibilityMode } from "@/lib/enums/app-shell";
import type { IsMilestoneRevealedInput } from "@/lib/types/app-shell";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Whether sidebar entries revealed by this milestone show under this visibility. */
export function isMilestoneRevealed({
  visibility,
  milestone,
}: IsMilestoneRevealedInput): boolean {
  return (
    visibility.type === NavVisibilityMode.All ||
    visibility.milestones.includes(milestone)
  );
}
