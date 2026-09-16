import { describe, expect, test } from "vitest";
import { OrganizationRole } from "@/lib/enums/organizations";
import { buildWorkspaceNavGroups } from "@/lib/helpers/app-shell/build-workspace-nav-groups";
import { isNavItemActive } from "@/lib/helpers/app-shell/is-nav-item-active";
import type { WorkspaceContext } from "@/lib/types/organizations";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildWorkspace(role: OrganizationRole): WorkspaceContext {
  return {
    organizationId: "org-1",
    organizationName: "Northwind Labs",
    organizationSlug: "northwind",
    memberId: "member-1",
    userId: "user-1",
    role,
  };
}

function labelsOf(role: OrganizationRole): string[][] {
  return buildWorkspaceNavGroups(buildWorkspace(role)).map((group) =>
    group.items.map((item) => item.label),
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildWorkspaceNavGroups", () => {
  test("members see the sections in storyboard order without Settings", () => {
    expect(labelsOf(OrganizationRole.Member)).toEqual([
      ["Search", "Pipelines", "Briefs", "Assessments", "Calls"],
      ["Members"],
    ]);
  });

  test.each([OrganizationRole.Owner, OrganizationRole.Admin])(
    "%s also sees Settings under Workspace",
    (role) => {
      expect(labelsOf(role)).toEqual([
        ["Search", "Pipelines", "Briefs", "Assessments", "Calls"],
        ["Members", "Settings"],
      ]);
    },
  );

  test("the second group is headed Workspace and the first has no heading", () => {
    const groups = buildWorkspaceNavGroups(buildWorkspace(OrganizationRole.Member));
    expect(groups.map((group) => group.label)).toEqual([null, "Workspace"]);
  });

  test("hrefs are built from the workspace slug", () => {
    const hrefs = buildWorkspaceNavGroups(buildWorkspace(OrganizationRole.Owner))
      .flatMap((group) => group.items)
      .map((item) => item.href);
    expect(hrefs).toEqual([
      "/org/northwind/search",
      "/org/northwind/pipelines",
      "/org/northwind/briefs",
      "/org/northwind/assessments",
      "/org/northwind/calls",
      "/org/northwind/members",
      "/org/northwind/settings",
    ]);
  });

  test("a lead page keeps Pipelines active and no other item", () => {
    const activeLabels = buildWorkspaceNavGroups(buildWorkspace(OrganizationRole.Owner))
      .flatMap((group) => group.items)
      .filter((item) => isNavItemActive("/org/northwind/leads/lead-1", item))
      .map((item) => item.label);
    expect(activeLabels).toEqual(["Pipelines"]);
  });

  test("an assessment events page keeps Assessments active", () => {
    const activeLabels = buildWorkspaceNavGroups(buildWorkspace(OrganizationRole.Member))
      .flatMap((group) => group.items)
      .filter((item) =>
        isNavItemActive("/org/northwind/assessments/a1/events", item),
      )
      .map((item) => item.label);
    expect(activeLabels).toEqual(["Assessments"]);
  });
});
