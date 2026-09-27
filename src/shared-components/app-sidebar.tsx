"use client";

import type { Icon } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback } from "react";
import {
  Code,
  EnvelopeSimple,
  FileText,
  Gear,
  GithubLogo,
  House,
  Kanban,
  MagnifyingGlass,
  Plus,
  Sparkle,
  UsersThree,
} from "@phosphor-icons/react";
import { useCopilotShortcut } from "@/hooks/use-copilot-shortcut";
import { AppNavIcon, AppShellContext } from "@/lib/enums/app-shell";
import { AppRoute } from "@/lib/enums/routes";
import { isNavItemActive } from "@/lib/helpers/app-shell/is-nav-item-active";
import {
  buildCopilotRoute,
  buildOrgInvitationRoute,
} from "@/lib/helpers/routes/build-org-route";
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
import { BorderBeam } from "@/shadcn-components/border-beam";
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

type CopilotSidebarCardProps = {
  orgSlug: string;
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
  [AppNavIcon.Candidates]: UsersThree,
  [AppNavIcon.Github]: GithubLogo,
  [AppNavIcon.Resume]: FileText,
  [AppNavIcon.Assessments]: Code,
  [AppNavIcon.Roles]: Kanban,
  [AppNavIcon.Search]: MagnifyingGlass,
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

// Also where Cmd/Ctrl+J lives outside the copilot page: there the composer claims
// the shortcut to focus itself, so this card only navigates from elsewhere.
/** The workspace's entry to Copilot: a highlighted card above the nav, with its shortcut. */
function CopilotSidebarCard({ orgSlug, pathname, onNavigate }: CopilotSidebarCardProps) {
  const router = useRouter();
  const copilotHref = buildCopilotRoute({ slug: orgSlug });
  const isActive =
    pathname === copilotHref || pathname.startsWith(`${copilotHref}/`);

  useCopilotShortcut(
    useCallback(() => {
      if (!isActive) router.push(copilotHref);
    }, [isActive, router, copilotHref]),
  );

  return (
    <SidebarGroup className="py-1">
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton
            asChild
            size="lg"
            isActive={isActive}
            tooltip="Copilot (⌘J)"
            className="border-border data-[active=true]:bg-background data-[active=true]:ring-border cursor-pointer border data-[active=true]:font-semibold data-[active=true]:ring-1 data-[active=true]:ring-inset"
          >
            <Link
              href={copilotHref}
              aria-current={isActive ? "page" : undefined}
              onClick={onNavigate}
            >
              <Sparkle weight="fill" className="text-primary" />
              <span className="flex-1">Copilot</span>
              <kbd
                aria-hidden="true"
                className="border-border text-muted-foreground shrink-0 rounded-sm border px-1.5 text-xs group-data-[collapsible=icon]:hidden"
              >
                ⌘J
              </kbd>
            </Link>
          </SidebarMenuButton>
          {isActive ? null : (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-md motion-reduce:hidden"
            >
              <BorderBeam
                size={40}
                duration={8}
                colorFrom="var(--primary)"
                colorTo="var(--accent-foreground)"
              />
            </div>
          )}
        </SidebarMenuItem>
      </SidebarMenu>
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
        {props.context === AppShellContext.Workspace ? (
          <CopilotSidebarCard
            orgSlug={props.activeWorkspace.organizationSlug}
            pathname={pathname}
            onNavigate={closeMobileSidebar}
          />
        ) : null}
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
