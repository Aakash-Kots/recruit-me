import { describe, expect, test } from "vitest";
import { AppNavIcon, AppNavMatch } from "@/lib/enums/app-shell";
import { isNavItemActive } from "@/lib/helpers/app-shell/is-nav-item-active";
import type { AppNavItem } from "@/lib/types/app-shell";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const OVERVIEW_ITEM: AppNavItem = {
  label: "Overview",
  href: "/dashboard",
  icon: AppNavIcon.Overview,
  match: { type: AppNavMatch.Exact },
};

const PIPELINES_ITEM: AppNavItem = {
  label: "Pipelines",
  href: "/org/northwind/pipelines",
  icon: AppNavIcon.Pipelines,
  match: {
    type: AppNavMatch.Prefix,
    prefixes: ["/org/northwind/pipelines", "/org/northwind/leads"],
  },
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isNavItemActive", () => {
  test("an exact item matches only its own href", () => {
    expect(isNavItemActive("/dashboard", OVERVIEW_ITEM)).toBe(true);
    expect(isNavItemActive("/dashboard/calls", OVERVIEW_ITEM)).toBe(false);
  });

  test.each([
    ["/org/northwind/pipelines", true],
    ["/org/northwind/pipelines/p1/settings", true],
    ["/org/northwind/leads/l1", true],
    ["/org/northwind/leads", true],
    ["/org/northwind/pipelinesx", false],
    ["/org/northwind/briefs", false],
    ["/org/northwind", false],
  ])("a prefix item on %s is active: %s", (pathname, expected) => {
    expect(isNavItemActive(pathname, PIPELINES_ITEM)).toBe(expected);
  });
});
