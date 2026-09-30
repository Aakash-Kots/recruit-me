import { describe, expect, test } from "vitest";
import { GuidedTourAdvance, TourPlacement } from "@/lib/enums/guided-tour";
import { toDriverSteps } from "@/lib/helpers/guided-tour/to-driver-steps";
import type { GuidedTourStep } from "@/lib/types/guided-tour";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildStep(
  advance: GuidedTourAdvance,
  placement = TourPlacement.Bottom,
): GuidedTourStep {
  return {
    selector: '[data-tour="target"]',
    placement,
    advance,
    title: "Title",
    body: "Body",
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toDriverSteps", () => {
  test.each([
    [TourPlacement.Right, "right", "center"],
    [TourPlacement.Left, "left", "center"],
    [TourPlacement.Bottom, "bottom", "center"],
    [TourPlacement.BottomStart, "bottom", "start"],
    [TourPlacement.BottomEnd, "bottom", "end"],
  ])("places %s as side %s, align %s", (placement, side, align) => {
    const [step] = toDriverSteps([
      buildStep(GuidedTourAdvance.Next, placement),
    ]);
    expect(step).toMatchObject({ side, align });
  });

  test("a Next-only tour hides Back on the first step and marks the last", () => {
    const steps = toDriverSteps([
      buildStep(GuidedTourAdvance.Next),
      buildStep(GuidedTourAdvance.Next),
      buildStep(GuidedTourAdvance.Next),
    ]);
    expect(
      steps.map(({ showBack, showNext, isLast }) => ({
        showBack,
        showNext,
        isLast,
      })),
    ).toEqual([
      { showBack: false, showNext: true, isLast: false },
      { showBack: true, showNext: true, isLast: false },
      { showBack: true, showNext: true, isLast: true },
    ]);
  });

  test("a TargetClick step hides Next and Back, and the step after it hides Back", () => {
    const steps = toDriverSteps([
      buildStep(GuidedTourAdvance.Next),
      buildStep(GuidedTourAdvance.TargetClick),
      buildStep(GuidedTourAdvance.Next),
      buildStep(GuidedTourAdvance.Next),
    ]);
    expect(steps.map(({ showBack }) => showBack)).toEqual([
      false,
      false,
      false,
      true,
    ]);
    expect(steps.map(({ showNext }) => showNext)).toEqual([
      true,
      false,
      true,
      true,
    ]);
  });

  test("keeps each step's copy and selector", () => {
    const [step] = toDriverSteps([buildStep(GuidedTourAdvance.Next)]);
    expect(step).toMatchObject({
      selector: '[data-tour="target"]',
      title: "Title",
      body: "Body",
    });
  });
});
