import { NavVisibilityMode } from "@/lib/enums/app-shell";
import { UserPrimaryIntent } from "@/lib/enums/onboarding";
import type { NavVisibility } from "@/lib/types/app-shell";
import type { ResolveNavVisibilityInput } from "@/lib/types/onboarding";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Only a hiring user still being walked through setup gets the growing sidebar;
// skipping the tour, or coming to take assessments, shows everything.
/** Whether the workspace sidebar lists every section or only those the workspace has earned. */
export function resolveNavVisibility({
  onboarding,
  milestones,
}: ResolveNavVisibilityInput): NavVisibility {
  return onboarding.primaryIntent === UserPrimaryIntent.Hiring &&
    onboarding.tourDismissedAt === null
    ? { type: NavVisibilityMode.Progressive, milestones }
    : { type: NavVisibilityMode.All };
}
