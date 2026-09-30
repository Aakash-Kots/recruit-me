import type { Alignment, Side } from "driver.js";
import type { GuidedTourAdvance, TourPlacement } from "@/lib/enums/guided-tour";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One popover in a guided tour. */
export type GuidedTourStep = {
  /** CSS selector for the element to spotlight, by convention `[data-tour="…"]`. */
  selector: string;
  placement: TourPlacement;
  advance: GuidedTourAdvance;
  title: string;
  body: string;
};

/** Where driver.js opens a popover relative to its target. */
export type GuidedTourPopoverPosition = {
  side: Side;
  align: Alignment;
};

/** A tour step resolved into what the driver.js popover shows. */
export type GuidedTourDriverStep = GuidedTourStep &
  GuidedTourPopoverPosition & {
    showBack: boolean;
    showNext: boolean;
    isLast: boolean;
  };
