import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AppNavIcon, AppNavMatch } from "@/lib/enums/app-shell";
import { OrgSection, OrgSettingsTab } from "@/lib/enums/organizations";
import { buildOrgRoute, buildOrgTabRoute } from "@/lib/helpers/routes/build-org-route";
import type { AppNavGroup } from "@/lib/types/app-shell";
import type { WorkspaceContext } from "@/lib/types/organizations";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Role candidates have no nav item of their own; they are reached from a role, so a
// role candidate page keeps Roles highlighted. Briefs live under Assessments. Search is
// a side tool rather than a section, so it gets its own group. Members can only
// open the Members tab of Settings, so their link goes straight there.
/** The workspace side's sidebar nav for this viewer, in display order. */
export function buildWorkspaceNavGroups(
  workspace: WorkspaceContext,
): AppNavGroup[] {
  const slug = workspace.organizationSlug;
  const rolesRoute = buildOrgRoute({ slug, section: OrgSection.Roles });
  const candidatesRoute = buildOrgRoute({
    slug,
    section: OrgSection.Candidates,
  });
  const assessmentsRoute = buildOrgRoute({
    slug,
    section: OrgSection.Assessments,
  });
  const searchRoute = buildOrgRoute({ slug, section: OrgSection.Search });
  const settingsRoute = buildOrgRoute({ slug, section: OrgSection.Settings });

  return [
    {
      label: null,
      items: [
        {
          label: "Overview",
          href: buildOrgRoute({ slug }),
          icon: AppNavIcon.Overview,
          match: { type: AppNavMatch.Exact },
        },
        {
          label: "Roles",
          href: rolesRoute,
          icon: AppNavIcon.Roles,
          match: {
            type: AppNavMatch.Prefix,
            prefixes: [
              rolesRoute,
              buildOrgRoute({ slug, section: OrgSection.RoleCandidates }),
            ],
          },
        },
        {
          label: "Candidates",
          href: candidatesRoute,
          icon: AppNavIcon.Candidates,
          match: { type: AppNavMatch.Prefix, prefixes: [candidatesRoute] },
        },
        {
          label: "Assessments",
          href: assessmentsRoute,
          icon: AppNavIcon.Assessments,
          match: { type: AppNavMatch.Prefix, prefixes: [assessmentsRoute] },
        },
      ],
    },
    {
      label: "Tools",
      items: [
        {
          label: "Search",
          href: searchRoute,
          icon: AppNavIcon.Search,
          match: { type: AppNavMatch.Prefix, prefixes: [searchRoute] },
        },
      ],
    },
    {
      label: "Workspace",
      items: [
        {
          label: "Settings",
          href: ORGANIZATION_MANAGER_ROLES.includes(workspace.role)
            ? settingsRoute
            : buildOrgTabRoute({
                slug,
                section: OrgSection.Settings,
                tab: OrgSettingsTab.Members,
              }),
          icon: AppNavIcon.Settings,
          match: { type: AppNavMatch.Prefix, prefixes: [settingsRoute] },
        },
      ],
    },
  ];
}
