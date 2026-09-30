import { GuidedTourAdvance, TourPlacement } from "@/lib/enums/guided-tour";
import type {
  GuidedTourDriverStep,
  GuidedTourPopoverPosition,
  GuidedTourStep,
} from "@/lib/types/guided-tour";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const POPOVER_POSITIONS: Record<TourPlacement, GuidedTourPopoverPosition> = {
  [TourPlacement.Right]: { side: "right", align: "center" },
  [TourPlacement.Left]: { side: "left", align: "center" },
  [TourPlacement.RightCentred]: { side: "right", align: "center" },
  [TourPlacement.Bottom]: { side: "bottom", align: "center" },
  [TourPlacement.BottomStart]: { side: "bottom", align: "start" },
  [TourPlacement.BottomEnd]: { side: "bottom", align: "end" },
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Back is hidden on a click-to-advance step, whose only way on is the click,
// and after one: going back would spotlight a target now covered by whatever
// the click opened.
/** Resolves each tour step's popover position and which buttons it shows. */
export function toDriverSteps(
  steps: readonly GuidedTourStep[],
): GuidedTourDriverStep[] {
  return steps.map((step, index) => ({
    ...step,
    ...POPOVER_POSITIONS[step.placement],
    showBack:
      index > 0 &&
      step.advance !== GuidedTourAdvance.TargetClick &&
      steps[index - 1]?.advance !== GuidedTourAdvance.TargetClick,
    showNext: step.advance === GuidedTourAdvance.Next,
    isLast: index === steps.length - 1,
  }));
}
