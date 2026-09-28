import type { ReactNode } from "react";
import { CANDIDATE_NAV_GROUPS } from "@/lib/constants/app-shell";
import { AppShellContext } from "@/lib/enums/app-shell";
import { buildWorkspaceNavGroups } from "@/lib/helpers/app-shell/build-workspace-nav-groups";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import type { AppShellAccount } from "@/lib/types/app-shell";
import type {
  PendingInvitationSummary,
  WorkspaceContext,
  WorkspaceSummary,
} from "@/lib/types/organizations";
import { SidebarInset, SidebarProvider } from "@/shadcn-components/sidebar";
import { AppShellHeader } from "@/shared-components/app-shell-header";
import { AppSidebar } from "@/shared-components/app-sidebar";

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
      defaultOpen: boolean;
      children: ReactNode;
    }
  | {
      context: AppShellContext.Workspace;
      account: AppShellAccount;
      workspaces: readonly WorkspaceSummary[];
      activeWorkspace: WorkspaceContext;
      defaultOpen: boolean;
      children: ReactNode;
    };

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The sidebar frame shared by the candidate dashboard and every workspace page. */
export function AppShell(props: AppShellProps) {
  const isCandidate = props.context === AppShellContext.Candidate;
  const navGroups = isCandidate
    ? CANDIDATE_NAV_GROUPS
    : buildWorkspaceNavGroups(props.activeWorkspace);
  const root = isCandidate
    ? null
    : {
        label: props.activeWorkspace.organizationName,
        href: buildOrgRoute({ slug: props.activeWorkspace.organizationSlug }),
      };

  return (
    <SidebarProvider defaultOpen={props.defaultOpen}>
      {props.context === AppShellContext.Candidate ? (
        <AppSidebar
          context={AppShellContext.Candidate}
          account={props.account}
          navGroups={navGroups}
          workspaces={props.workspaces}
          pendingInvitations={props.pendingInvitations}
          isSearchable={props.isSearchable}
        />
      ) : (
        <AppSidebar
          context={AppShellContext.Workspace}
          account={props.account}
          navGroups={navGroups}
          workspaces={props.workspaces}
          activeWorkspace={props.activeWorkspace}
        />
      )}
      {/* On desktop the page is a card that scrolls inside itself, so its rounded
          top edge and the sticky header stay put over the sidebar canvas. */}
      <SidebarInset className="md:border-border min-w-0 md:h-[calc(100svh-1rem)] md:overflow-y-auto md:border">
        <AppShellHeader navGroups={navGroups} root={root} />
        {/* A `fill` page stretches to the card's full height, so a sticky footer
            rests on the bottom edge even when the content is short. */}
        <div className="flex-1 px-4 py-6 has-data-[layout=fill]:flex has-data-[layout=fill]:flex-col has-data-[layout=full-bleed]:p-0 sm:px-6">
          <div className="mx-auto w-full max-w-[120rem] has-data-[layout=fill]:flex has-data-[layout=fill]:flex-1 has-data-[layout=fill]:flex-col has-data-[layout=full-bleed]:max-w-none">
            {props.children}
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
