import { describe, expect, test } from "vitest";
import { CANDIDATE_NAV_GROUPS } from "@/lib/constants/app-shell";
import { NavVisibilityMode } from "@/lib/enums/app-shell";
import { OrganizationRole } from "@/lib/enums/organizations";
import { buildWorkspaceNavGroups } from "@/lib/helpers/app-shell/build-workspace-nav-groups";
import { resolveBreadcrumbTrail } from "@/lib/helpers/app-shell/resolve-breadcrumb-trail";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const WORKSPACE_NAV_GROUPS = buildWorkspaceNavGroups({
  workspace: {
    organizationId: "org-1",
    organizationName: "Northwind Labs",
    organizationSlug: "northwind",
    memberId: "member-1",
    userId: "user-1",
    role: OrganizationRole.Member,
  },
  visibility: { type: NavVisibilityMode.All },
});

const WORKSPACE_ROOT: BreadcrumbItem = {
  label: "northwind",
  href: "/org/northwind",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveBreadcrumbTrail", () => {
  test("a candidate section page is the current crumb with no root", () => {
    expect(
      resolveBreadcrumbTrail({
        pathname: "/dashboard/github",
        navGroups: CANDIDATE_NAV_GROUPS,
        root: null,
        pageTrail: null,
      }),
    ).toEqual([{ label: "GitHub", href: null }]);
  });

  test("a nested candidate page links back to its section", () => {
    expect(
      resolveBreadcrumbTrail({
        pathname: "/dashboard/resume/revise",
        navGroups: CANDIDATE_NAV_GROUPS,
        root: null,
        pageTrail: null,
      }),
    ).toEqual([{ label: "Resume", href: "/dashboard/resume" }]);
  });

  test("the candidate overview matches only the bare dashboard", () => {
    expect(
      resolveBreadcrumbTrail({
        pathname: "/dashboard",
        navGroups: CANDIDATE_NAV_GROUPS,
        root: null,
        pageTrail: null,
      }),
    ).toEqual([{ label: "Overview", href: null }]);
  });

  test("a workspace detail page shows the root and its section as links", () => {
    expect(
      resolveBreadcrumbTrail({
        pathname: "/org/northwind/assessments/briefs/brief-1",
        navGroups: WORKSPACE_NAV_GROUPS,
        root: WORKSPACE_ROOT,
        pageTrail: null,
      }),
    ).toEqual([
      WORKSPACE_ROOT,
      { label: "Assessments", href: "/org/northwind/assessments" },
    ]);
  });

  test("a page trail replaces everything after the root", () => {
    const pageTrail: BreadcrumbItem[] = [
      { label: "Roles", href: "/org/northwind/roles" },
      { label: "Ada Chen", href: null },
    ];
    expect(
      resolveBreadcrumbTrail({
        pathname: "/org/northwind/role-candidates/role-candidate-1",
        navGroups: WORKSPACE_NAV_GROUPS,
        root: WORKSPACE_ROOT,
        pageTrail,
      }),
    ).toEqual([WORKSPACE_ROOT, ...pageTrail]);
  });

  test("the workspace overview shows the root then Overview", () => {
    expect(
      resolveBreadcrumbTrail({
        pathname: "/org/northwind",
        navGroups: WORKSPACE_NAV_GROUPS,
        root: WORKSPACE_ROOT,
        pageTrail: null,
      }),
    ).toEqual([WORKSPACE_ROOT, { label: "Overview", href: null }]);
  });

  test("a pathname no nav item owns leaves only the root", () => {
    expect(
      resolveBreadcrumbTrail({
        pathname: "/org/northwind/unknown",
        navGroups: WORKSPACE_NAV_GROUPS,
        root: WORKSPACE_ROOT,
        pageTrail: null,
      }),
    ).toEqual([WORKSPACE_ROOT]);
    expect(
      resolveBreadcrumbTrail({
        pathname: "/dashboard/unknown",
        navGroups: CANDIDATE_NAV_GROUPS,
        root: null,
        pageTrail: null,
      }),
    ).toEqual([]);
  });
});
