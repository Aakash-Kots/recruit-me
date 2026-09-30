import CandidateAssessmentsLoading from "@/app/dashboard/(shell)/assessments/(index)/loading";
import OrgOverviewLoading from "@/app/org/[orgSlug]/(overview)/loading";
import AssessmentsIndexLayout from "@/app/org/[orgSlug]/assessments/(index)/layout";
import AssessmentsIndexLoading from "@/app/org/[orgSlug]/assessments/(index)/loading";
import CandidatesIndexLayout from "@/app/org/[orgSlug]/candidates/(index)/layout";
import TrackedCandidatesLoading from "@/app/org/[orgSlug]/candidates/(index)/loading";
import NewCopilotChatLoading from "@/app/org/[orgSlug]/copilot/(new)/loading";
import RolesLoading from "@/app/org/[orgSlug]/roles/(index)/loading";
import SearchLoading from "@/app/org/[orgSlug]/search/loading";
import GeneralSettingsLoading from "@/app/org/[orgSlug]/settings/(general)/loading";
import CompanyContextSettingsLoading from "@/app/org/[orgSlug]/settings/company-context/loading";
import ConnectedAppsLoading from "@/app/org/[orgSlug]/settings/connected-apps/loading";
import GithubSettingsLoading from "@/app/org/[orgSlug]/settings/github/loading";
import SettingsLayout from "@/app/org/[orgSlug]/settings/layout";
import MembersSettingsLoading from "@/app/org/[orgSlug]/settings/members/loading";
import { OrgSection, OrgSettingsTab } from "@/lib/enums/organizations";
import { AppRoute } from "@/lib/enums/routes";
import {
  buildCopilotRoute,
  buildOrgRoute,
  buildOrgTabRoute,
} from "@/lib/helpers/routes/build-org-route";
import type {
  BuildWorkspaceRouteSkeletonsInput,
  RouteSkeletons,
} from "@/lib/types/app-shell";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// What Next itself streams first: the section's own layout around its page's
// `loading.tsx`, so Settings keeps its real header and tabs.
/** The skeleton the workspace shell paints the moment a sidebar, tab, crumb or switcher link is clicked. */
export function buildWorkspaceRouteSkeletons({
  workspace,
  workspaces,
}: BuildWorkspaceRouteSkeletonsInput): RouteSkeletons {
  const slug = workspace.organizationSlug;
  const settingsParams = Promise.resolve({ orgSlug: slug });
  const settingsTabRoute = (tab: OrgSettingsTab): string =>
    buildOrgTabRoute({ slug, section: OrgSection.Settings, tab });

  return {
    ...Object.fromEntries(
      workspaces.map((summary) => [
        buildOrgRoute({ slug: summary.slug }),
        <OrgOverviewLoading key={summary.id} />,
      ]),
    ),
    [AppRoute.Assessments]: <CandidateAssessmentsLoading />,
    [buildCopilotRoute({ slug })]: <NewCopilotChatLoading />,
    [buildOrgRoute({ slug, section: OrgSection.Roles })]: <RolesLoading />,
    [buildOrgRoute({ slug, section: OrgSection.Candidates })]: (
      <CandidatesIndexLayout>
        <TrackedCandidatesLoading />
      </CandidatesIndexLayout>
    ),
    [buildOrgRoute({ slug, section: OrgSection.Assessments })]: (
      <AssessmentsIndexLayout>
        <AssessmentsIndexLoading />
      </AssessmentsIndexLayout>
    ),
    [buildOrgRoute({ slug, section: OrgSection.Search })]: <SearchLoading />,
    [buildOrgRoute({ slug, section: OrgSection.Settings })]: (
      <SettingsLayout params={settingsParams}>
        <GeneralSettingsLoading />
      </SettingsLayout>
    ),
    [settingsTabRoute(OrgSettingsTab.Members)]: (
      <SettingsLayout params={settingsParams}>
        <MembersSettingsLoading />
      </SettingsLayout>
    ),
    [settingsTabRoute(OrgSettingsTab.Github)]: (
      <SettingsLayout params={settingsParams}>
        <GithubSettingsLoading />
      </SettingsLayout>
    ),
    [settingsTabRoute(OrgSettingsTab.CompanyContext)]: (
      <SettingsLayout params={settingsParams}>
        <CompanyContextSettingsLoading />
      </SettingsLayout>
    ),
    [settingsTabRoute(OrgSettingsTab.ConnectedApps)]: (
      <SettingsLayout params={settingsParams}>
        <ConnectedAppsLoading />
      </SettingsLayout>
    ),
  };
}
