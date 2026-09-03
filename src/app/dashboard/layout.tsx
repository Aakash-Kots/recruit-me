import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { DashboardSidebar } from "@/app/dashboard/components/dashboard-sidebar";
import { AppRoute } from "@/lib/enums/routes";
import { getUser } from "@/server/auth";
import { findProfileSearchability } from "@/server/services/candidate-profile/find-profile-searchability";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/shadcn-components/sidebar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DashboardLayoutProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Signed-in shell: the authoritative auth gate plus the sidebar app frame. */
export default async function DashboardLayout({
  children,
}: DashboardLayoutProps) {
  // The middleware only proves a cookie was sent; this proves it resolves.
  const user = await getUser();
  if (!user) redirect(AppRoute.Login);

  const isSearchable = await findProfileSearchability({ userId: user.id });

  return (
    <SidebarProvider>
      <DashboardSidebar isSearchable={isSearchable} />
      <SidebarInset>
        <header className="border-border/60 bg-background/70 sticky top-0 z-10 flex h-14 items-center gap-2 border-b px-4 backdrop-blur-md">
          <SidebarTrigger className="cursor-pointer" />
        </header>
        <div className="flex-1 px-6 py-10">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
