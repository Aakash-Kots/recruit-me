import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { buildWorkspaceRouteSkeletons } from "@/app/org/[orgSlug]/components/workspace-route-skeletons";
import { SIDEBAR_STATE_COOKIE } from "@/lib/constants/app-shell";
import { AppShellContext } from "@/lib/enums/app-shell";
import { requireUserWithIntent } from "@/server/auth";
import { requireWorkspace } from "@/server/organizations";
import { findWorkspaceSetupProgress } from "@/server/services/organizations/find-workspace-setup-progress";
import { listUserOrganizations } from "@/server/services/organizations/list-user-organizations";
import { AppShell } from "@/shared-components/app-shell";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OrgLayoutProps = {
  children: ReactNode;
  params: Promise<{ orgSlug: string }>;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Workspace shell: resolves membership, then frames every page in the sidebar. */
export default async function OrgLayout({ children, params }: OrgLayoutProps) {
  const { orgSlug } = await params;
  const workspace = await requireWorkspace(orgSlug);
  // requireWorkspace already resolved the session, so this memoized read is free.
  const [{ user, onboarding }, workspaces, progress, cookieStore] =
    await Promise.all([
      requireUserWithIntent(),
      listUserOrganizations({ userId: workspace.userId }),
      findWorkspaceSetupProgress({ organizationId: workspace.organizationId }),
      cookies(),
    ]);

  return (
    <AppShell
      context={AppShellContext.Workspace}
      account={{ name: user.name, email: user.email, image: user.image ?? null }}
      workspaces={workspaces}
      activeWorkspace={workspace}
      onboarding={onboarding}
      progress={progress}
      defaultOpen={cookieStore.get(SIDEBAR_STATE_COOKIE)?.value !== "false"}
      routeSkeletons={buildWorkspaceRouteSkeletons({ workspace, workspaces })}
    >
      {children}
    </AppShell>
  );
}
