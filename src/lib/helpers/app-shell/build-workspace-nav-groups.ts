import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AppNavIcon, AppNavMatch } from "@/lib/enums/app-shell";
import { OrgSection, OrgSettingsTab } from "@/lib/enums/organizations";
import { buildOrgRoute, buildOrgTabRoute } from "@/lib/helpers/routes/build-org-route";
import type { AppNavGroup } from "@/lib/types/app-shell";
import type { WorkspaceContext } from "@/lib/types/organizations";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Leads have no nav item of their own; they are reached from a pipeline, so a
// lead page keeps Pipelines highlighted. Briefs live under Assessments, search
// under Candidates. Members can only open the Members tab of Settings, so their
// link goes straight there.
/** The workspace side's sidebar nav for this viewer, in display order. */
export function buildWorkspaceNavGroups(
  workspace: WorkspaceContext,
): AppNavGroup[] {
  const slug = workspace.organizationSlug;
  const pipelinesRoute = buildOrgRoute({ slug, section: OrgSection.Pipelines });
  const candidatesRoute = buildOrgRoute({
    slug,
    section: OrgSection.Candidates,
  });
  const assessmentsRoute = buildOrgRoute({
    slug,
    section: OrgSection.Assessments,
  });
  const callsRoute = buildOrgRoute({ slug, section: OrgSection.Calls });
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
          label: "Candidates",
          href: candidatesRoute,
          icon: AppNavIcon.Candidates,
          match: { type: AppNavMatch.Prefix, prefixes: [candidatesRoute] },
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
