"use client";

import type { Icon } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Buildings,
  CalendarDots,
  EnvelopeSimple,
  FileText,
  GithubLogo,
  PaperPlaneTilt,
  Plus,
  ShieldCheck,
  UserCircle,
} from "@phosphor-icons/react";
import { SidebarVisibilityToggle } from "@/app/dashboard/components/sidebar-visibility-toggle";
import { SignOutButton } from "@/shared-components/sign-out-button";
import { AppRoute } from "@/lib/enums/routes";
import {
  buildOrgInvitationRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import type {
  PendingInvitationSummary,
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
} from "@/shadcn-components/sidebar";
import { ThemeToggle } from "@/shared-components/theme-toggle";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DashboardSidebarProps = {
  /** Whether to surface the platform-admin group; false for every normal user. */
  isPlatformAdmin: boolean;
  isSearchable: boolean;
  workspaces: WorkspaceSummary[];
  pendingInvitations: PendingInvitationSummary[];
};

type WorkspacesGroupProps = {
  workspaces: WorkspaceSummary[];
  pendingInvitations: PendingInvitationSummary[];
};

type PlatformGroupProps = {
  pathname: string;
};

type NavItem = {
  route: AppRoute;
  label: string;
  icon: Icon;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NAV_ITEMS: readonly NavItem[] = [
  { route: AppRoute.Dashboard, label: "Profile", icon: UserCircle },
  { route: AppRoute.Resume, label: "Resume", icon: FileText },
  { route: AppRoute.Github, label: "GitHub", icon: GithubLogo },
  { route: AppRoute.Calls, label: "Calls", icon: CalendarDots },
  { route: AppRoute.Assessments, label: "Assessments", icon: PaperPlaneTilt },
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Profile owns the bare /dashboard root, so only it matches exactly; the rest
// are prefixes to stay active on nested routes (e.g. a future /resume/[id]).
/** Whether a nav route is the one the current pathname belongs to. */
function isRouteActive(pathname: string, route: AppRoute): boolean {
  if (route === AppRoute.Dashboard) return pathname === route;
  return pathname === route || pathname.startsWith(`${route}/`);
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Pending invitations are listed here because the login flow keeps no return
// path: someone who signed up from an invitation link needs a way back to it.
function WorkspacesGroup({
  workspaces,
  pendingInvitations,
}: WorkspacesGroupProps) {
  return (
    <SidebarGroup>
      <SidebarGroupLabel>Workspaces</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {workspaces.map((workspace) => (
            <SidebarMenuItem key={workspace.id}>
              <SidebarMenuButton asChild>
                <Link
                  href={buildOrgRoute({ slug: workspace.slug })}
                  className="cursor-pointer"
                >
                  <Buildings />
                  <span>{workspace.name}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
          {pendingInvitations.map((invitation) => (
            <SidebarMenuItem key={invitation.id}>
              <SidebarMenuButton asChild>
                <Link
                  href={buildOrgInvitationRoute({ invitationId: invitation.id })}
                  className="cursor-pointer"
                >
                  <EnvelopeSimple />
                  <span>Join {invitation.organizationName}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
          <SidebarMenuItem>
            <SidebarMenuButton asChild>
              <Link href={AppRoute.OrgNew} className="cursor-pointer">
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

// Rendered only for staff. The link being hidden is presentation, not
// authorization: /dashboard/imports is gated by requirePlatformAdmin in its own layout.
function PlatformGroup({ pathname }: PlatformGroupProps) {
  return (
    <SidebarGroup>
      <SidebarGroupLabel>Platform</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              isActive={isRouteActive(pathname, AppRoute.DashboardImports)}
            >
              <Link href={AppRoute.DashboardImports} className="cursor-pointer">
                <ShieldCheck />
                <span>Imports</span>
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

/** The dashboard app-shell nav: sections, plus footer session controls. */
export function DashboardSidebar({
  isPlatformAdmin,
  isSearchable,
  workspaces,
  pendingInvitations,
}: DashboardSidebarProps) {
  const pathname = usePathname();

  return (
    <Sidebar>
      <SidebarHeader>
        <Link
          href={AppRoute.Dashboard}
          className="flex cursor-pointer items-center gap-2 px-2 py-1.5 font-mono text-sm font-semibold tracking-tight"
        >
          <GithubLogo weight="fill" className="text-primary size-5" />
          recruit-me
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_ITEMS.map((item) => (
                <SidebarMenuItem key={item.route}>
                  <SidebarMenuButton
                    asChild
                    isActive={isRouteActive(pathname, item.route)}
                  >
                    <Link href={item.route} className="cursor-pointer">
                      <item.icon />
                      <span>{item.label}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <WorkspacesGroup
          workspaces={workspaces}
          pendingInvitations={pendingInvitations}
        />
        {isPlatformAdmin && <PlatformGroup pathname={pathname} />}
      </SidebarContent>

      <SidebarFooter>
        <SidebarVisibilityToggle isSearchable={isSearchable} />
        <div className="flex items-center justify-between gap-2 px-2">
          <ThemeToggle />
          <SignOutButton />
        </div>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
