import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AppNavIcon, AppNavMatch } from "@/lib/enums/app-shell";
import { OrgSection } from "@/lib/enums/organizations";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import type { AppNavGroup, AppNavItem } from "@/lib/types/app-shell";
import type { WorkspaceContext } from "@/lib/types/organizations";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Leads have no nav item of their own; they are reached from a pipeline, so a
// lead page keeps Pipelines highlighted.
/** The workspace side's sidebar nav for this viewer, in display order. */
export function buildWorkspaceNavGroups(
  workspace: WorkspaceContext,
): AppNavGroup[] {
  const slug = workspace.organizationSlug;
  const pipelinesRoute = buildOrgRoute({ slug, section: OrgSection.Pipelines });
  const searchRoute = buildOrgRoute({ slug, section: OrgSection.Search });
  const briefsRoute = buildOrgRoute({ slug, section: OrgSection.Briefs });
  const assessmentsRoute = buildOrgRoute({
    slug,
    section: OrgSection.Assessments,
  });
  const callsRoute = buildOrgRoute({ slug, section: OrgSection.Calls });
  const membersRoute = buildOrgRoute({ slug, section: OrgSection.Members });
  const settingsRoute = buildOrgRoute({ slug, section: OrgSection.Settings });

  const membersItem: AppNavItem = {
    label: "Members",
    href: membersRoute,
    icon: AppNavIcon.Members,
    match: { type: AppNavMatch.Prefix, prefixes: [membersRoute] },
  };
  const settingsItem: AppNavItem = {
    label: "Settings",
    href: settingsRoute,
    icon: AppNavIcon.Settings,
    match: { type: AppNavMatch.Prefix, prefixes: [settingsRoute] },
  };

  return [
    {
      label: null,
      items: [
        {
          label: "Search",
          href: searchRoute,
          icon: AppNavIcon.Search,
          match: { type: AppNavMatch.Prefix, prefixes: [searchRoute] },
        },
        {
          label: "Pipelines",
          href: pipelinesRoute,
          icon: AppNavIcon.Pipelines,
          match: {
            type: AppNavMatch.Prefix,
            prefixes: [
              pipelinesRoute,
              buildOrgRoute({ slug, section: OrgSection.Leads }),
            ],
          },
        },
        {
          label: "Briefs",
          href: briefsRoute,
          icon: AppNavIcon.Briefs,
          match: { type: AppNavMatch.Prefix, prefixes: [briefsRoute] },
        },
        {
          label: "Assessments",
          href: assessmentsRoute,
          icon: AppNavIcon.Assessments,
          match: { type: AppNavMatch.Prefix, prefixes: [assessmentsRoute] },
        },
        {
          label: "Calls",
          href: callsRoute,
          icon: AppNavIcon.Calls,
          match: { type: AppNavMatch.Prefix, prefixes: [callsRoute] },
        },
      ],
    },
    {
      label: "Workspace",
      items: ORGANIZATION_MANAGER_ROLES.includes(workspace.role)
        ? [membersItem, settingsItem]
        : [membersItem],
    },
  ];
}
