"use client";

import type { Icon } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ClipboardText,
  Code,
  EnvelopeSimple,
  FileText,
  Gear,
  GithubLogo,
  House,
  Kanban,
  MagnifyingGlass,
  Plus,
  Users,
  VideoCamera,
} from "@phosphor-icons/react";
import { AppNavIcon, AppShellContext } from "@/lib/enums/app-shell";
import { AppRoute } from "@/lib/enums/routes";
import { isNavItemActive } from "@/lib/helpers/app-shell/is-nav-item-active";
import { buildOrgInvitationRoute } from "@/lib/helpers/routes/build-org-route";
import type { AppNavGroup, AppShellAccount } from "@/lib/types/app-shell";
import type {
  PendingInvitationSummary,
  WorkspaceContext,
  WorkspaceSummary,
} from "@/lib/types/organizations";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/shadcn-components/sidebar";
import { AccountMenu } from "@/shared-components/account-menu";
import { WorkspaceSwitcher } from "@/shared-components/workspace-switcher";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AppSidebarProps =
  | {
      context: AppShellContext.Candidate;
      account: AppShellAccount;
      navGroups: readonly AppNavGroup[];
      workspaces: readonly WorkspaceSummary[];
      pendingInvitations: readonly PendingInvitationSummary[];
      isSearchable: boolean;
    }
  | {
      context: AppShellContext.Workspace;
      account: AppShellAccount;
      navGroups: readonly AppNavGroup[];
      workspaces: readonly WorkspaceSummary[];
      activeWorkspace: WorkspaceContext;
    };

type NavGroupSectionProps = {
  group: AppNavGroup;
  pathname: string;
  onNavigate: () => void;
};

type CandidateWorkspacesGroupProps = {
  pendingInvitations: readonly PendingInvitationSummary[];
  onNavigate: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NAV_ICONS: Record<AppNavIcon, Icon> = {
  [AppNavIcon.Overview]: House,
  [AppNavIcon.Github]: GithubLogo,
  [AppNavIcon.Resume]: FileText,
  [AppNavIcon.Assessments]: Code,
  [AppNavIcon.Calls]: VideoCamera,
  [AppNavIcon.Search]: MagnifyingGlass,
  [AppNavIcon.Pipelines]: Kanban,
  [AppNavIcon.Briefs]: ClipboardText,
  [AppNavIcon.Members]: Users,
  [AppNavIcon.Settings]: Gear,
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function NavGroupSection({ group, pathname, onNavigate }: NavGroupSectionProps) {
  return (
    <SidebarGroup className="py-1">
      {group.label === null ? null : (
        <SidebarGroupLabel className="font-mono tracking-wider uppercase">
          {group.label}
        </SidebarGroupLabel>
      )}
      <SidebarGroupContent>
        <SidebarMenu className="gap-px">
          {group.items.map((item) => {
            const isActive = isNavItemActive(pathname, item);
            const ItemIcon = NAV_ICONS[item.icon];

            return (
              <SidebarMenuItem key={item.href}>
                {isActive ? (
                  <span
                    aria-hidden
                    className="bg-primary absolute inset-y-1.5 -left-2 w-0.75 rounded-r-sm group-data-[collapsible=icon]:hidden"
                  />
                ) : null}
                <SidebarMenuButton
                  asChild
                  isActive={isActive}
                  tooltip={item.label}
                  className="data-[active=true]:bg-background data-[active=true]:ring-border [&>svg]:text-muted-foreground data-[active=true]:[&>svg]:text-foreground cursor-pointer data-[active=true]:font-semibold data-[active=true]:ring-1 data-[active=true]:ring-inset"
                >
                  <Link
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    onClick={onNavigate}
                  >
                    <ItemIcon />
                    <span>{item.label}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

// Invitations stay in the sidebar rather than only the switcher: someone who
// signed up from an invitation link has no other way back to it.
function CandidateWorkspacesGroup({
  pendingInvitations,
  onNavigate,
}: CandidateWorkspacesGroupProps) {
  return (
    <SidebarGroup className="py-1">
      <SidebarGroupLabel className="font-mono tracking-wider uppercase">
        Workspaces
      </SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu className="gap-px">
          {pendingInvitations.map((invitation) => {
            const label = `Join ${invitation.organizationName}`;
            return (
              <SidebarMenuItem key={invitation.id}>
                <SidebarMenuButton
                  asChild
                  tooltip={label}
                  className="[&>svg]:text-muted-foreground cursor-pointer"
                >
                  <Link
                    href={buildOrgInvitationRoute({ invitationId: invitation.id })}
                    onClick={onNavigate}
                  >
                    <EnvelopeSimple />
                    <span>{label}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              tooltip="Create a workspace"
              className="[&>svg]:text-muted-foreground cursor-pointer"
            >
              <Link href={AppRoute.OrgNew} onClick={onNavigate}>
                <Plus />
                <span>Create a workspace</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The shared app sidebar: workspace switcher, nav, and account menu, collapsing to an icon rail. */
export function AppSidebar(props: AppSidebarProps) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const closeMobileSidebar = () => setOpenMobile(false);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        {props.context === AppShellContext.Candidate ? (
          <WorkspaceSwitcher
            context={AppShellContext.Candidate}
            account={props.account}
            workspaces={props.workspaces}
          />
        ) : (
          <WorkspaceSwitcher
            context={AppShellContext.Workspace}
            account={props.account}
            workspaces={props.workspaces}
            activeWorkspace={props.activeWorkspace}
          />
        )}
      </SidebarHeader>

      <SidebarContent>
        {props.navGroups.map((group, index) => (
          <NavGroupSection
            key={group.label ?? index}
            group={group}
            pathname={pathname}
            onNavigate={closeMobileSidebar}
          />
        ))}
        {props.context === AppShellContext.Candidate ? (
          <CandidateWorkspacesGroup
            pendingInvitations={props.pendingInvitations}
            onNavigate={closeMobileSidebar}
          />
        ) : null}
      </SidebarContent>

      <SidebarFooter className="border-sidebar-border border-t">
        {props.context === AppShellContext.Candidate ? (
          <AccountMenu
            context={AppShellContext.Candidate}
            account={props.account}
            isSearchable={props.isSearchable}
          />
        ) : (
          <AccountMenu
            context={AppShellContext.Workspace}
            account={props.account}
          />
        )}
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
