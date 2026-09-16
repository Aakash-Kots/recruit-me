import { describe, expect, test } from "vitest";
import { AuthAudience } from "@/lib/enums/auth";
import { AppRoute } from "@/lib/enums/routes";
import { resolveAuthDestinations } from "@/lib/helpers/auth/resolve-auth-destinations";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveAuthDestinations", () => {
  test("sends a candidate to the dashboard, new or returning", () => {
    expect(
      resolveAuthDestinations({
        callbackPath: AppRoute.Dashboard,
        audience: AuthAudience.Candidate,
      }),
    ).toEqual({
      newUserPath: AppRoute.Dashboard,
      returningPath: AppRoute.Dashboard,
    });
  });

  test("sends a new company account to create a workspace and a returning one through the org root", () => {
    expect(
      resolveAuthDestinations({
        callbackPath: AppRoute.Dashboard,
        audience: AuthAudience.Company,
      }),
    ).toEqual({
      newUserPath: AppRoute.OrgNew,
      returningPath: AppRoute.OrgRoot,
    });
  });

  test("an explicit callback wins for both paths, whichever audience was chosen", () => {
    const callbackPath = "/org/invitations/abc";

    for (const audience of Object.values(AuthAudience)) {
      expect(resolveAuthDestinations({ callbackPath, audience })).toEqual({
        newUserPath: callbackPath,
        returningPath: callbackPath,
      });
    }
  });
});
