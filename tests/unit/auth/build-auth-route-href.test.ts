import { describe, expect, test } from "vitest";
import { AppRoute } from "@/lib/enums/routes";
import { buildAuthRouteHref } from "@/lib/helpers/auth/build-auth-route-href";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildAuthRouteHref", () => {
  test("omits the query param when the callback path is the welcome default", () => {
    expect(
      buildAuthRouteHref({
        route: AppRoute.Login,
        callbackPath: AppRoute.Welcome,
      }),
    ).toBe("/login");
  });

  test("carries the dashboard, which is no longer the default, as a query param", () => {
    expect(
      buildAuthRouteHref({
        route: AppRoute.Login,
        callbackPath: AppRoute.Dashboard,
      }),
    ).toBe("/login?callbackURL=%2Fdashboard");
  });

  test("carries a non-default callback path as a single-encoded query param", () => {
    expect(
      buildAuthRouteHref({
        route: AppRoute.Login,
        callbackPath: "/dashboard/assessments",
      }),
    ).toBe("/login?callbackURL=%2Fdashboard%2Fassessments");
  });

  test("encodes exactly once, never re-encoding an already-percent-encoded character", () => {
    const href = buildAuthRouteHref({
      route: AppRoute.Login,
      callbackPath: "/dashboard/assessments",
    });

    expect(href).not.toContain("%25");
  });

  test("works for a route other than login", () => {
    expect(
      buildAuthRouteHref({
        route: AppRoute.Signup,
        callbackPath: "/dashboard/github",
      }),
    ).toBe("/signup?callbackURL=%2Fdashboard%2Fgithub");
  });
});
