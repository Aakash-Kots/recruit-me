import { describe, expect, test } from "vitest";
import { NavVisibilityMode } from "@/lib/enums/app-shell";
import { WorkspaceMilestone } from "@/lib/enums/onboarding";
import { OrganizationRole } from "@/lib/enums/organizations";
import { buildWorkspaceNavGroups } from "@/lib/helpers/app-shell/build-workspace-nav-groups";
import { isNavItemActive } from "@/lib/helpers/app-shell/is-nav-item-active";
import type { AppNavGroup } from "@/lib/types/app-shell";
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

function buildAllNavGroups(role: OrganizationRole): AppNavGroup[] {
  return buildWorkspaceNavGroups({
    workspace: buildWorkspace(role),
    visibility: { type: NavVisibilityMode.All },
  });
}

function progressiveLabels(
  milestones: readonly WorkspaceMilestone[],
): string[][] {
  return buildWorkspaceNavGroups({
    workspace: buildWorkspace(OrganizationRole.Owner),
    visibility: { type: NavVisibilityMode.Progressive, milestones },
  }).map((group) => group.items.map((item) => item.label));
}

function labelsOf(role: OrganizationRole): string[][] {
  return buildAllNavGroups(role).map((group) =>
    group.items.map((item) => item.label),
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildWorkspaceNavGroups", () => {
  test.each([
    OrganizationRole.Owner,
    OrganizationRole.Admin,
    OrganizationRole.Member,
  ])("%s sees the sections, then Search under Tools, then Settings under Workspace", (role) => {
    expect(labelsOf(role)).toEqual([
      ["Overview", "Roles", "Candidates", "Assessments"],
      ["Search"],
      ["Settings"],
    ]);
  });

  test("a member's Settings link opens the Members tab, the only one they can see", () => {
    const settings = buildAllNavGroups(OrganizationRole.Member)
      .flatMap((group) => group.items)
      .find((item) => item.label === "Settings");
    expect(settings?.href).toBe("/org/northwind/settings/members");
  });

  test.each([
    "/org/northwind/settings",
    "/org/northwind/settings/members",
    "/org/northwind/settings/github",
  ])("%s keeps Settings active", (pathname) => {
    const activeLabels = buildAllNavGroups(OrganizationRole.Member)
      .flatMap((group) => group.items)
      .filter((item) => isNavItemActive(pathname, item))
      .map((item) => item.label);
    expect(activeLabels).toEqual(["Settings"]);
  });

  test("the later groups are headed Tools and Workspace and the first has no heading", () => {
    const groups = buildAllNavGroups(OrganizationRole.Member);
    expect(groups.map((group) => group.label)).toEqual([null, "Tools", "Workspace"]);
  });

  test("hrefs are built from the workspace slug", () => {
    const hrefs = buildAllNavGroups(OrganizationRole.Owner)
      .flatMap((group) => group.items)
      .map((item) => item.href);
    expect(hrefs).toEqual([
      "/org/northwind",
      "/org/northwind/roles",
      "/org/northwind/candidates",
      "/org/northwind/assessments",
      "/org/northwind/search",
      "/org/northwind/settings",
    ]);
  });

  test.each([
    "/org/northwind/assessments",
    "/org/northwind/assessments/briefs",
    "/org/northwind/assessments/briefs/brief-1",
  ])("%s keeps Assessments active", (pathname) => {
    const activeLabels = buildAllNavGroups(OrganizationRole.Owner)
      .flatMap((group) => group.items)
      .filter((item) => isNavItemActive(pathname, item))
      .map((item) => item.label);
    expect(activeLabels).toEqual(["Assessments"]);
  });

  test.each([
    "/org/northwind/candidates",
    "/org/northwind/candidates/profile-1",
  ])("%s keeps Candidates active", (pathname) => {
    const activeLabels = buildAllNavGroups(OrganizationRole.Member)
      .flatMap((group) => group.items)
      .filter((item) => isNavItemActive(pathname, item))
      .map((item) => item.label);
    expect(activeLabels).toEqual(["Candidates"]);
  });

  test("the search page keeps only Search active", () => {
    const activeLabels = buildAllNavGroups(OrganizationRole.Member)
      .flatMap((group) => group.items)
      .filter((item) => isNavItemActive("/org/northwind/search", item))
      .map((item) => item.label);
    expect(activeLabels).toEqual(["Search"]);
  });

  test("the workspace root keeps only Overview active", () => {
    const activeLabels = buildAllNavGroups(OrganizationRole.Member)
      .flatMap((group) => group.items)
      .filter((item) => isNavItemActive("/org/northwind", item))
      .map((item) => item.label);
    expect(activeLabels).toEqual(["Overview"]);
  });

  test("a role candidate page keeps Roles active and no other item", () => {
    const activeLabels = buildAllNavGroups(OrganizationRole.Owner)
      .flatMap((group) => group.items)
      .filter((item) => isNavItemActive("/org/northwind/role-candidates/role-candidate-1", item))
      .map((item) => item.label);
    expect(activeLabels).toEqual(["Roles"]);
  });

  test("an assessment events page keeps Assessments active", () => {
    const activeLabels = buildAllNavGroups(OrganizationRole.Member)
      .flatMap((group) => group.items)
      .filter((item) =>
        isNavItemActive("/org/northwind/assessments/a1/events", item),
      )
      .map((item) => item.label);
    expect(activeLabels).toEqual(["Assessments"]);
  });
});

describe("buildWorkspaceNavGroups with a progressive sidebar", () => {
  test("a workspace with no milestones lists only Overview and Settings", () => {
    expect(progressiveLabels([])).toEqual([["Overview"], ["Settings"]]);
  });

  test("a role reveals Roles", () => {
    expect(progressiveLabels([WorkspaceMilestone.HasRole])).toEqual([
      ["Overview", "Roles"],
      ["Settings"],
    ]);
  });

  test("a draft assessment reveals nothing new", () => {
    expect(
      progressiveLabels([
        WorkspaceMilestone.HasRole,
        WorkspaceMilestone.HasDraftAssessment,
      ]),
    ).toEqual([["Overview", "Roles"], ["Settings"]]);
  });

  test("a published assessment brings back the Tools group with Search", () => {
    const groups = buildWorkspaceNavGroups({
      workspace: buildWorkspace(OrganizationRole.Owner),
      visibility: {
        type: NavVisibilityMode.Progressive,
        milestones: [
          WorkspaceMilestone.HasRole,
          WorkspaceMilestone.HasPublishedAssessment,
        ],
      },
    });
    expect(groups.map((group) => group.label)).toEqual([null, "Tools", "Workspace"]);
    expect(groups.map((group) => group.items.map((item) => item.label))).toEqual([
      ["Overview", "Roles"],
      ["Search"],
      ["Settings"],
    ]);
  });

  test("a sent assessment with every earlier milestone lists the full sidebar", () => {
    expect(
      progressiveLabels([
        WorkspaceMilestone.HasRole,
        WorkspaceMilestone.HasDraftAssessment,
        WorkspaceMilestone.HasPublishedAssessment,
        WorkspaceMilestone.HasSentAssessment,
      ]),
    ).toEqual(labelsOf(OrganizationRole.Owner));
  });
});
