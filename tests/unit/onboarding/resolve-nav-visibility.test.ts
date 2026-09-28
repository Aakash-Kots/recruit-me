import { describe, expect, test } from "vitest";
import { NavVisibilityMode } from "@/lib/enums/app-shell";
import { UserPrimaryIntent, WorkspaceMilestone } from "@/lib/enums/onboarding";
import { resolveNavVisibility } from "@/lib/helpers/onboarding/resolve-nav-visibility";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MILESTONES = [WorkspaceMilestone.HasRole];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveNavVisibility", () => {
  test("a hiring user still in the tour gets the progressive sidebar", () => {
    expect(
      resolveNavVisibility({
        onboarding: {
          primaryIntent: UserPrimaryIntent.Hiring,
          tourDismissedAt: null,
        },
        milestones: MILESTONES,
      }),
    ).toEqual({ type: NavVisibilityMode.Progressive, milestones: MILESTONES });
  });

  test("a hiring user who dismissed the tour sees everything", () => {
    expect(
      resolveNavVisibility({
        onboarding: {
          primaryIntent: UserPrimaryIntent.Hiring,
          tourDismissedAt: new Date("2026-09-28T00:00:00Z"),
        },
        milestones: MILESTONES,
      }),
    ).toEqual({ type: NavVisibilityMode.All });
  });

  test.each([UserPrimaryIntent.Assessment, null])(
    "intent %s sees everything",
    (primaryIntent) => {
      expect(
        resolveNavVisibility({
          onboarding: { primaryIntent, tourDismissedAt: null },
          milestones: MILESTONES,
        }),
      ).toEqual({ type: NavVisibilityMode.All });
    },
  );
});
