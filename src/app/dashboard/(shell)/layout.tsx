import type { ReactNode } from "react";
import { cookies } from "next/headers";
import ProfileLoading from "@/app/dashboard/(shell)/(home)/loading";
import AgenticProfileLoading from "@/app/dashboard/(shell)/agentic-profile/loading";
import CandidateAssessmentsLoading from "@/app/dashboard/(shell)/assessments/(index)/loading";
import GithubLoading from "@/app/dashboard/(shell)/github/loading";
import ResumeLoading from "@/app/dashboard/(shell)/resume/(index)/loading";
import OrgOverviewLoading from "@/app/org/[orgSlug]/(overview)/loading";
import { SIDEBAR_STATE_COOKIE } from "@/lib/constants/app-shell";
import { AppShellContext } from "@/lib/enums/app-shell";
import { AppRoute } from "@/lib/enums/routes";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import type { RouteSkeletons } from "@/lib/types/app-shell";
import type { WorkspaceSummary } from "@/lib/types/organizations";
import { requireUserWithIntent } from "@/server/auth";
import { findProfileSearchability } from "@/server/services/candidate-profile/find-profile-searchability";
import { listPendingInvitationsForEmail } from "@/server/services/organizations/list-pending-invitations-for-email";
import { listUserOrganizations } from "@/server/services/organizations/list-user-organizations";
import { AppShell } from "@/shared-components/app-shell";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ShellLayoutProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Each page's own `loading.tsx`, so the instant skeleton and the one Next
// streams afterwards are the same markup.
/** The skeleton the candidate shell paints the moment a sidebar or switcher link is clicked. */
function buildCandidateRouteSkeletons(
  workspaces: readonly WorkspaceSummary[],
): RouteSkeletons {
  return {
    [AppRoute.Dashboard]: <ProfileLoading />,
    [AppRoute.Github]: <GithubLoading />,
    [AppRoute.Resume]: <ResumeLoading />,
    [AppRoute.Assessments]: <CandidateAssessmentsLoading />,
    [AppRoute.AgenticProfile]: <AgenticProfileLoading />,
    ...Object.fromEntries(
      workspaces.map((workspace) => [
        buildOrgRoute({ slug: workspace.slug }),
        <OrgOverviewLoading key={workspace.id} />,
      ]),
    ),
  };
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The sidebar app frame shared by every candidate page except the workbench. */
export default async function ShellLayout({ children }: ShellLayoutProps) {
  // Gated here rather than in the root layout, which also covers the workbench.
  const { user, onboarding } = await requireUserWithIntent();

  const [isSearchable, workspaces, pendingInvitations, cookieStore] =
    await Promise.all([
      findProfileSearchability({ userId: user.id }),
      listUserOrganizations({ userId: user.id }),
      listPendingInvitationsForEmail({ email: user.email }),
      cookies(),
    ]);

  return (
    <AppShell
      context={AppShellContext.Candidate}
      account={{ name: user.name, email: user.email, image: user.image ?? null }}
      workspaces={workspaces}
      pendingInvitations={pendingInvitations}
      isSearchable={isSearchable}
      userId={user.id}
      onboarding={onboarding}
      defaultOpen={cookieStore.get(SIDEBAR_STATE_COOKIE)?.value !== "false"}
      routeSkeletons={buildCandidateRouteSkeletons(workspaces)}
    >
      {children}
    </AppShell>
  );
}
