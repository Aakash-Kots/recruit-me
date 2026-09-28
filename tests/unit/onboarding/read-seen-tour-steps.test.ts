import { describe, expect, test } from "vitest";
import { TourStep } from "@/lib/enums/onboarding";
import { readSeenTourSteps } from "@/lib/helpers/onboarding/read-seen-tour-steps";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const USER_ID = "user-1";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readSeenTourSteps", () => {
  test("returns the stored steps for the same user", () => {
    expect(
      readSeenTourSteps({
        persisted: {
          userId: USER_ID,
          seenSteps: [TourStep.CompanyStart, TourStep.RolesRevealed],
        },
        userId: USER_ID,
      }),
    ).toEqual([TourStep.CompanyStart, TourStep.RolesRevealed]);
  });

  test.each([null, "user-2"])(
    "starts over when the stored user is %s",
    (storedUserId) => {
      expect(
        readSeenTourSteps({
          persisted: { userId: storedUserId, seenSteps: [TourStep.CompanyStart] },
          userId: USER_ID,
        }),
      ).toEqual([]);
    },
  );

  test("drops step keys that no longer exist", () => {
    expect(
      readSeenTourSteps({
        persisted: {
          userId: USER_ID,
          seenSteps: ["retired_step", TourStep.SearchRevealed],
        },
        userId: USER_ID,
      }),
    ).toEqual([TourStep.SearchRevealed]);
  });
});
