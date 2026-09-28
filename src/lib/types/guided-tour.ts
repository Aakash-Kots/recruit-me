import type { TourPlacement } from "@/lib/enums/guided-tour";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One popover in a guided tour. */
export type GuidedTourStep = {
  /** CSS selector for the element to spotlight, by convention `[data-tour="…"]`. */
  selector: string;
  placement: TourPlacement;
  title: string;
  body: string;
};
