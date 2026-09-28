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

const ROLES_ITEM: AppNavItem = {
  label: "Roles",
  href: "/org/northwind/roles",
  icon: AppNavIcon.Roles,
  match: {
    type: AppNavMatch.Prefix,
    prefixes: ["/org/northwind/roles", "/org/northwind/role-candidates"],
  },
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isNavItemActive", () => {
  test("an exact item matches only its own href", () => {
    expect(isNavItemActive("/dashboard", OVERVIEW_ITEM)).toBe(true);
    expect(isNavItemActive("/dashboard/github", OVERVIEW_ITEM)).toBe(false);
  });

  test.each([
    ["/org/northwind/roles", true],
    ["/org/northwind/roles/p1/settings", true],
    ["/org/northwind/role-candidates/l1", true],
    ["/org/northwind/role-candidates", true],
    ["/org/northwind/rolesx", false],
    ["/org/northwind/briefs", false],
    ["/org/northwind", false],
  ])("a prefix item on %s is active: %s", (pathname, expected) => {
    expect(isNavItemActive(pathname, ROLES_ITEM)).toBe(expected);
  });
});
