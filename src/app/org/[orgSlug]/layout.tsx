import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { SIDEBAR_STATE_COOKIE } from "@/lib/constants/app-shell";
import { AppShellContext } from "@/lib/enums/app-shell";
import { requireUser } from "@/server/auth";
import { requireWorkspace } from "@/server/organizations";
import { listUserOrganizations } from "@/server/services/organizations/list-user-organizations";
import { Toaster } from "@/shadcn-components/sonner";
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
  const [user, workspaces, cookieStore] = await Promise.all([
    requireUser(),
    listUserOrganizations({ userId: workspace.userId }),
    cookies(),
  ]);

  return (
    <AppShell
      context={AppShellContext.Workspace}
      account={{ name: user.name, email: user.email, image: user.image ?? null }}
      workspaces={workspaces}
      activeWorkspace={workspace}
      defaultOpen={cookieStore.get(SIDEBAR_STATE_COOKIE)?.value !== "false"}
    >
      {children}
      <Toaster />
    </AppShell>
  );
}
