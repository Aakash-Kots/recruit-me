import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AppNavIcon, AppNavMatch } from "@/lib/enums/app-shell";
import { TourTarget, WorkspaceMilestone } from "@/lib/enums/onboarding";
import { OrgSection, OrgSettingsTab } from "@/lib/enums/organizations";
import { isMilestoneRevealed } from "@/lib/helpers/app-shell/is-milestone-revealed";
import { buildOrgRoute, buildOrgTabRoute } from "@/lib/helpers/routes/build-org-route";
import type {
  AppNavGroup,
  BuildWorkspaceNavGroupsInput,
} from "@/lib/types/app-shell";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Role candidates have no nav item of their own; they are reached from a role, so a
// role candidate page keeps Roles highlighted. Briefs live under Assessments. Search is
// a side tool rather than a section, so it gets its own group. Members can only
// open the Members tab of Settings, so their link goes straight there. A
// progressive sidebar drops items not yet revealed, then any group left empty.
/** The workspace side's sidebar nav for this viewer, in display order. */
export function buildWorkspaceNavGroups({
  workspace,
  visibility,
}: BuildWorkspaceNavGroupsInput): AppNavGroup[] {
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

  const groups: AppNavGroup[] = [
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
          tourId: TourTarget.NavRoles,
          revealedBy: WorkspaceMilestone.HasRole,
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
          tourId: TourTarget.NavCandidates,
          revealedBy: WorkspaceMilestone.HasSentAssessment,
          match: { type: AppNavMatch.Prefix, prefixes: [candidatesRoute] },
        },
        {
          label: "Assessments",
          href: assessmentsRoute,
          icon: AppNavIcon.Assessments,
          tourId: TourTarget.NavAssessments,
          revealedBy: WorkspaceMilestone.HasSentAssessment,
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
          tourId: TourTarget.NavSearch,
          revealedBy: WorkspaceMilestone.HasPublishedAssessment,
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
          tourId: TourTarget.NavSettings,
          match: { type: AppNavMatch.Prefix, prefixes: [settingsRoute] },
        },
      ],
    },
  ];

  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          item.revealedBy === undefined ||
          isMilestoneRevealed({ visibility, milestone: item.revealedBy }),
      ),
    }))
    .filter((group) => group.items.length > 0);
}
