import type { ReactNode } from "react";
import { OrgSidebar } from "@/app/org/[orgSlug]/components/org-sidebar";
import { requireWorkspace } from "@/server/organizations";
import { listUserOrganizations } from "@/server/services/organizations/list-user-organizations";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/shadcn-components/sidebar";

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
  const workspaces = await listUserOrganizations({ userId: workspace.userId });

  return (
    <SidebarProvider>
      <OrgSidebar workspace={workspace} workspaces={workspaces} />
      <SidebarInset>
        <header className="border-border/60 bg-background/70 sticky top-0 z-10 flex h-14 items-center gap-2 border-b px-4 backdrop-blur-md">
          <SidebarTrigger className="cursor-pointer" />
        </header>
        <div className="flex-1 px-6 py-10">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
