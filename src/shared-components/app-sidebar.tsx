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
  TerminalWindow,
  UsersThree,
} from "@phosphor-icons/react";
import { useCopilotShortcut } from "@/hooks/use-copilot-shortcut";
import { usePendingPathname } from "@/hooks/use-pending-pathname";
import { useTourAnchor } from "@/hooks/use-tour-anchor";
import { AppNavIcon, AppShellContext } from "@/lib/enums/app-shell";
import { TourTarget } from "@/lib/enums/onboarding";
import { AppRoute } from "@/lib/enums/routes";
import { isNavItemActive } from "@/lib/helpers/app-shell/is-nav-item-active";
import {
  buildCopilotRoute,
  buildOrgInvitationRoute,
} from "@/lib/helpers/routes/build-org-route";
import type {
  AppNavGroup,
  AppNavItem,
  AppShellAccount,
} from "@/lib/types/app-shell";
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
  useSidebar,
} from "@/shadcn-components/sidebar";
import { BorderBeam } from "@/shadcn-components/border-beam";
import { AccountMenu } from "@/shared-components/account-menu";
import { WorkspaceSwitcher } from "@/shared-components/workspace-switcher";
import { usePendingNavigationStore } from "@/stores/pending-navigation-store";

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
      /** False while a progressive sidebar hasn't revealed Copilot yet; its shortcut goes with it. */
      showCopilot: boolean;
    };

type NavItemProps = {
  item: AppNavItem;
  pathname: string;
  onNavigate: () => void;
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
  [AppNavIcon.AgenticProfile]: TerminalWindow,
  [AppNavIcon.Roles]: Kanban,
  [AppNavIcon.Search]: MagnifyingGlass,
  [AppNavIcon.Settings]: Gear,
};

// The icon grows to 18px beside a label but keeps the primitive's 16px in the
// collapsed rail, whose 32px buttons leave no room for more.
const NAV_BUTTON_CLASS_NAME =
  "h-9 cursor-pointer transition-colors [&>svg]:size-4.5 group-data-[collapsible=icon]:[&>svg]:size-4 [&>svg]:text-muted-foreground data-[active=true]:bg-accent data-[active=true]:hover:bg-accent data-[active=true]:text-accent-foreground data-[active=true]:hover:text-accent-foreground data-[active=true]:font-medium data-[active=true]:[&>svg]:text-primary";

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function NavItem({ item, pathname, onNavigate }: NavItemProps) {
  const isActive = isNavItemActive(pathname, item);
  const ItemIcon = NAV_ICONS[item.icon];
  const beginNavigation = usePendingNavigationStore((state) => state.begin);
  useTourAnchor(item.tourId);

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={isActive}
        tooltip={item.label}
        className={NAV_BUTTON_CLASS_NAME}
        data-tour={item.tourId}
      >
        <Link
          href={item.href}
          aria-current={isActive ? "page" : undefined}
          onClick={onNavigate}
          onNavigate={() => beginNavigation(item.href)}
        >
          <ItemIcon weight={isActive ? "fill" : "regular"} />
          <span>{item.label}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function NavGroupSection({ group, pathname, onNavigate }: NavGroupSectionProps) {
  return (
    <SidebarGroup className="py-1.5">
      {group.label === null ? null : (
        <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
      )}
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.5">
          {group.items.map((item) => (
            <NavItem
              key={item.href}
              item={item}
              pathname={pathname}
              onNavigate={onNavigate}
            />
          ))}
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
  const beginNavigation = usePendingNavigationStore((state) => state.begin);
  const copilotHref = buildCopilotRoute({ slug: orgSlug });
  const isActive =
    pathname === copilotHref || pathname.startsWith(`${copilotHref}/`);
  useTourAnchor(TourTarget.CopilotCard);

  useCopilotShortcut(
    useCallback(() => {
      if (isActive) return;
      beginNavigation(copilotHref);
      router.push(copilotHref);
    }, [isActive, beginNavigation, router, copilotHref]),
  );

  return (
    <SidebarGroup className="py-1.5">
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton
            asChild
            size="lg"
            isActive={isActive}
            tooltip="Copilot (⌘J)"
            data-tour={TourTarget.CopilotCard}
            className="bg-background ring-border data-[active=true]:bg-accent data-[active=true]:hover:bg-accent data-[active=true]:text-accent-foreground data-[active=true]:hover:text-accent-foreground cursor-pointer shadow-xs ring-1 transition-colors data-[active=true]:font-medium data-[active=true]:shadow-none data-[active=true]:ring-0 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:data-[active=true]:bg-accent group-data-[collapsible=icon]:shadow-none group-data-[collapsible=icon]:ring-0"
          >
            <Link
              href={copilotHref}
              aria-current={isActive ? "page" : undefined}
              onClick={onNavigate}
              onNavigate={() => beginNavigation(copilotHref)}
            >
              <Sparkle weight="fill" className="text-primary" />
              <span className="flex-1 group-data-[collapsible=icon]:hidden">Copilot</span>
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
              className="pointer-events-none absolute inset-0 rounded-md group-data-[collapsible=icon]:hidden motion-reduce:hidden"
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
    <SidebarGroup className="py-1.5">
      <SidebarGroupLabel>Workspaces</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.5">
          {pendingInvitations.map((invitation) => {
            const label = `Join ${invitation.organizationName}`;
            return (
              <SidebarMenuItem key={invitation.id}>
                <SidebarMenuButton
                  asChild
                  tooltip={label}
                  className={NAV_BUTTON_CLASS_NAME}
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
              className={NAV_BUTTON_CLASS_NAME}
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
  const currentPathname = usePathname();
  const pendingPathname = usePendingPathname();
  // The destination lights up on click, not when the server answers.
  const pathname = pendingPathname ?? currentPathname;
  const { setOpenMobile } = useSidebar();
  const closeMobileSidebar = () => setOpenMobile(false);

  return (
    <Sidebar collapsible="icon" variant="inset">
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
        {props.context === AppShellContext.Workspace && props.showCopilot ? (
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

      <SidebarFooter>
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
    </Sidebar>
  );
}
