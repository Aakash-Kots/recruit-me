import type { ReactNode } from "react";
import { AdminSidebar } from "@/app/admin/components/admin-sidebar";
import { requirePlatformAdmin } from "@/server/platform";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/shadcn-components/sidebar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AdminLayoutProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Platform-admin shell: 404s a non-admin, then frames every page in the sidebar. */
export default async function AdminLayout({ children }: AdminLayoutProps) {
  await requirePlatformAdmin();

  return (
    <SidebarProvider>
      <AdminSidebar />
      <SidebarInset>
        <header className="border-border/60 bg-background/70 sticky top-0 z-10 flex h-14 items-center gap-2 border-b px-4 backdrop-blur-md">
          <SidebarTrigger className="cursor-pointer" />
        </header>
        <div className="flex-1 px-6 py-10">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
