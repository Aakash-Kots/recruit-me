import type { ReactNode } from "react";
import { CANDIDATE_NAV_GROUPS } from "@/lib/constants/app-shell";
import { AppShellContext, NavVisibilityMode } from "@/lib/enums/app-shell";
import { WorkspaceMilestone } from "@/lib/enums/onboarding";
import { OrganizationRole } from "@/lib/enums/organizations";
import { buildWorkspaceNavGroups } from "@/lib/helpers/app-shell/build-workspace-nav-groups";
import { isMilestoneRevealed } from "@/lib/helpers/app-shell/is-milestone-revealed";
import { resolveNavVisibility } from "@/lib/helpers/onboarding/resolve-nav-visibility";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import type { AppShellAccount, RouteSkeletons } from "@/lib/types/app-shell";
import type {
  UserOnboardingState,
  WorkspaceSetupProgress,
} from "@/lib/types/onboarding";
import type {
  PendingInvitationSummary,
  WorkspaceContext,
  WorkspaceSummary,
} from "@/lib/types/organizations";
import { SidebarInset, SidebarProvider } from "@/shadcn-components/sidebar";
import { AppShellHeader } from "@/shared-components/app-shell-header";
import { AppSidebar } from "@/shared-components/app-sidebar";
import { OnboardingTourHost } from "@/shared-components/onboarding-tour-host";
import { PendingRouteOutlet } from "@/shared-components/pending-route-outlet";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AppShellProps =
  | {
      context: AppShellContext.Candidate;
      account: AppShellAccount;
      workspaces: readonly WorkspaceSummary[];
      pendingInvitations: readonly PendingInvitationSummary[];
      isSearchable: boolean;
      userId: string;
      onboarding: UserOnboardingState;
      defaultOpen: boolean;
      /** Painted the instant a navigation to their pathname starts. */
      routeSkeletons: RouteSkeletons;
      children: ReactNode;
    }
  | {
      context: AppShellContext.Workspace;
      account: AppShellAccount;
      workspaces: readonly WorkspaceSummary[];
      activeWorkspace: WorkspaceContext;
      onboarding: UserOnboardingState;
      progress: WorkspaceSetupProgress;
      defaultOpen: boolean;
      /** Painted the instant a navigation to their pathname starts. */
      routeSkeletons: RouteSkeletons;
      children: ReactNode;
    };

type WorkspaceSidebarProps = {
  account: AppShellAccount;
  workspaces: readonly WorkspaceSummary[];
  activeWorkspace: WorkspaceContext;
  onboarding: UserOnboardingState;
  progress: WorkspaceSetupProgress;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** The workspace sidebar, listing only the sections this viewer's setup has revealed. */
function WorkspaceSidebar({
  account,
  workspaces,
  activeWorkspace,
  onboarding,
  progress,
}: WorkspaceSidebarProps) {
  const visibility = resolveNavVisibility({
    onboarding,
    milestones: progress.milestones,
  });

  return (
    <AppSidebar
      context={AppShellContext.Workspace}
      account={account}
      navGroups={buildWorkspaceNavGroups({
        workspace: activeWorkspace,
        visibility,
      })}
      workspaces={workspaces}
      activeWorkspace={activeWorkspace}
      showCopilot={isMilestoneRevealed({
        visibility,
        milestone: WorkspaceMilestone.HasPublishedAssessment,
      })}
    />
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The header resolves breadcrumbs from the full nav: a section hidden from a
// progressive sidebar still renders when opened directly, so it keeps its crumb.
/** The sidebar frame shared by the candidate dashboard and every workspace page. */
export function AppShell(props: AppShellProps) {
  const isCandidate = props.context === AppShellContext.Candidate;
  const navGroups = isCandidate
    ? CANDIDATE_NAV_GROUPS
    : buildWorkspaceNavGroups({
        workspace: props.activeWorkspace,
        visibility: { type: NavVisibilityMode.All },
      });
  const root = isCandidate
    ? null
    : {
        label: props.activeWorkspace.organizationName,
        href: buildOrgRoute({ slug: props.activeWorkspace.organizationSlug }),
      };

  // A page marked `data-shell-sidebar="hidden"` goes full screen: the sidebar
  // drops out and the page card loses its inset margin, border, and radius. The
  // inset's own peer variants outrank a `:has()` one, hence the `!` overrides.
  return (
    <SidebarProvider
      defaultOpen={props.defaultOpen}
      className="[&:has([data-shell-sidebar=hidden])>[data-slot=sidebar]]:hidden"
    >
      {props.context === AppShellContext.Candidate ? (
        <>
          <OnboardingTourHost
            context={AppShellContext.Candidate}
            userId={props.userId}
            onboarding={props.onboarding}
          />
          <AppSidebar
            context={AppShellContext.Candidate}
            account={props.account}
            navGroups={navGroups}
            workspaces={props.workspaces}
            pendingInvitations={props.pendingInvitations}
            isSearchable={props.isSearchable}
          />
        </>
      ) : (
        <>
          <OnboardingTourHost
            context={AppShellContext.Workspace}
            userId={props.activeWorkspace.userId}
            onboarding={props.onboarding}
            isOwner={props.activeWorkspace.role === OrganizationRole.Owner}
            progress={props.progress}
          />
          <WorkspaceSidebar
            account={props.account}
            workspaces={props.workspaces}
            activeWorkspace={props.activeWorkspace}
            onboarding={props.onboarding}
            progress={props.progress}
          />
        </>
      )}
      {/* On desktop the page is a card that scrolls inside itself, so its rounded
          top edge and the sticky header stay put over the sidebar canvas. A page
          marked `data-shell-header="hidden"` brings its own top bar instead. */}
      <SidebarInset className="md:border-border min-w-0 md:h-[calc(100svh-1rem)] md:overflow-y-auto md:border has-data-[shell-sidebar=hidden]:m-0! has-data-[shell-sidebar=hidden]:rounded-none! has-data-[shell-sidebar=hidden]:shadow-none! md:has-data-[shell-sidebar=hidden]:h-svh md:has-data-[shell-sidebar=hidden]:border-0 [&:has([data-shell-header=hidden])>header]:hidden">
        <AppShellHeader navGroups={navGroups} root={root} />
        {/* A `fill` page stretches to the card's full height, so a sticky footer
            rests on the bottom edge even when the content is short. */}
        <div className="flex-1 px-4 py-6 has-data-[layout=fill]:flex has-data-[layout=fill]:flex-col has-data-[layout=full-bleed]:p-0 sm:px-6">
          <div className="mx-auto w-full max-w-[120rem] has-data-[layout=fill]:flex has-data-[layout=fill]:flex-1 has-data-[layout=fill]:flex-col has-data-[layout=full-bleed]:max-w-none">
            <PendingRouteOutlet skeletons={props.routeSkeletons}>
              {props.children}
            </PendingRouteOutlet>
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
