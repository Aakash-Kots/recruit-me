"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck, UserCircle } from "@phosphor-icons/react";
import { AppRoute } from "@/lib/enums/routes";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/shadcn-components/sidebar";
import { SignOutButton } from "@/shared-components/sign-out-button";
import { ThemeToggle } from "@/shared-components/theme-toggle";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The platform-admin app-shell nav: sections, plus footer session controls. */
export function AdminSidebar() {
  const pathname = usePathname();
  const isImportsActive = pathname.startsWith(AppRoute.AdminImports);

  return (
    <Sidebar>
      <SidebarHeader>
        <Link
          href={AppRoute.AdminImports}
          className="flex cursor-pointer items-center gap-2 px-2 py-1.5 font-mono text-sm font-semibold tracking-tight"
        >
          <ShieldCheck weight="fill" className="text-primary size-5" />
          recruit-me admin
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={isImportsActive}>
                  <Link href={AppRoute.AdminImports} className="cursor-pointer">
                    <ShieldCheck />
                    <span>Imports</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild>
              <Link href={AppRoute.Dashboard} className="cursor-pointer">
                <UserCircle />
                <span>Back to your profile</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="flex items-center justify-between gap-2 px-2">
          <ThemeToggle />
          <SignOutButton />
        </div>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
