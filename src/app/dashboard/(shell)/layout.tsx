import type { ReactNode } from "react";
import { DashboardSidebar } from "@/app/dashboard/components/dashboard-sidebar";
import { requireUser } from "@/server/auth";
import { findProfileSearchability } from "@/server/services/candidate-profile/find-profile-searchability";
import { listPendingInvitationsForEmail } from "@/server/services/organizations/list-pending-invitations-for-email";
import { listUserOrganizations } from "@/server/services/organizations/list-user-organizations";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/shadcn-components/sidebar";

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
  // Repeat the root gate so this layout is safe alone; memoized getUser makes it free.
  const user = await requireUser();

  const [isSearchable, workspaces, pendingInvitations] = await Promise.all([
    findProfileSearchability({ userId: user.id }),
    listUserOrganizations({ userId: user.id }),
    listPendingInvitationsForEmail({ email: user.email }),
  ]);

  return (
    <SidebarProvider>
      <DashboardSidebar
        isSearchable={isSearchable}
        workspaces={workspaces}
        pendingInvitations={pendingInvitations}
      />
      <SidebarInset>
        <header className="border-border/60 bg-background/70 sticky top-0 z-10 flex h-14 items-center gap-2 border-b px-4 backdrop-blur-md">
          <SidebarTrigger className="cursor-pointer" />
        </header>
        <div className="flex-1 px-6 py-10">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
