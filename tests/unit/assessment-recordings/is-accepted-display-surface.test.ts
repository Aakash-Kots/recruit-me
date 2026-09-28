import { describe, expect, test } from "vitest";
import {
  ASSESSMENT_FOLLOW_UP_ACCEPTED_DISPLAY_SURFACES,
  ASSESSMENT_RECORDING_ACCEPTED_DISPLAY_SURFACES,
} from "@/lib/constants/assessment-recordings";
import { DisplaySurface } from "@/lib/enums/assessment-recordings";
import { isAcceptedDisplaySurface } from "@/lib/helpers/assessment-recordings/is-accepted-display-surface";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isAcceptedDisplaySurface", () => {
  test("an entire monitor is accepted for the work session", () => {
    expect(
      isAcceptedDisplaySurface({
        surface: DisplaySurface.Monitor,
        accepted: ASSESSMENT_RECORDING_ACCEPTED_DISPLAY_SURFACES,
      }),
    ).toBe(true);
  });

  test("an unreported surface is accepted, since it cannot be told apart", () => {
    expect(
      isAcceptedDisplaySurface({
        surface: undefined,
        accepted: ASSESSMENT_RECORDING_ACCEPTED_DISPLAY_SURFACES,
      }),
    ).toBe(true);
  });

  test.each(["window", "browser"])("a %s share is refused for the work session", (surface) => {
    expect(
      isAcceptedDisplaySurface({
        surface,
        accepted: ASSESSMENT_RECORDING_ACCEPTED_DISPLAY_SURFACES,
      }),
    ).toBe(false);
  });

  test.each(["browser", "monitor"])("a %s share is accepted for the follow-up", (surface) => {
    expect(
      isAcceptedDisplaySurface({
        surface,
        accepted: ASSESSMENT_FOLLOW_UP_ACCEPTED_DISPLAY_SURFACES,
      }),
    ).toBe(true);
  });

  test("a window share is refused for the follow-up", () => {
    expect(
      isAcceptedDisplaySurface({
        surface: "window",
        accepted: ASSESSMENT_FOLLOW_UP_ACCEPTED_DISPLAY_SURFACES,
      }),
    ).toBe(false);
  });
});
