import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { SIDEBAR_STATE_COOKIE } from "@/lib/constants/app-shell";
import { AppShellContext } from "@/lib/enums/app-shell";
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
    >
      {children}
    </AppShell>
  );
}
