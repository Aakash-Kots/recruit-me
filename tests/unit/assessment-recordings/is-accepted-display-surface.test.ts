import { describe, expect, test } from "vitest";
import { DisplaySurface } from "@/lib/enums/assessment-recordings";
import { isAcceptedDisplaySurface } from "@/lib/helpers/assessment-recordings/is-accepted-display-surface";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isAcceptedDisplaySurface", () => {
  test("an entire monitor is accepted", () => {
    expect(isAcceptedDisplaySurface(DisplaySurface.Monitor)).toBe(true);
  });

  test("an unreported surface is accepted, since it cannot be told apart", () => {
    expect(isAcceptedDisplaySurface(undefined)).toBe(true);
  });

  test.each(["window", "browser"])("a %s share is refused", (surface) => {
    expect(isAcceptedDisplaySurface(surface)).toBe(false);
  });
});
