"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  CaretUpDown,
  Desktop,
  MagnifyingGlass,
  Moon,
  SignOut,
  Sun,
} from "@phosphor-icons/react";
import { updateSearchVisibility } from "@/app/dashboard/actions";
import { signOut } from "@/lib/auth-client";
import { AppShellContext } from "@/lib/enums/app-shell";
import { AvatarSize } from "@/lib/enums/avatar";
import { AppRoute } from "@/lib/enums/routes";
import { Theme } from "@/lib/enums/theme";
import type { AppShellAccount } from "@/lib/types/app-shell";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/shadcn-components/sidebar";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AccountMenuProps =
  | {
      context: AppShellContext.Candidate;
      account: AppShellAccount;
      isSearchable: boolean;
    }
  | { context: AppShellContext.Workspace; account: AppShellAccount };

type SearchVisibilityItemProps = {
  isSearchable: boolean;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ThemeRadioGroup() {
  const { theme, setTheme } = useTheme();
  const [isMounted, setIsMounted] = useState(false);

  // The stored theme lives in localStorage, so it is unknowable during SSR.
  useEffect(() => setIsMounted(true), []);

  return (
    <>
      <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
        Theme
      </DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={isMounted ? theme : undefined}
        onValueChange={setTheme}
      >
        <DropdownMenuRadioItem
          value={Theme.System}
          className="cursor-pointer"
          onSelect={(event) => event.preventDefault()}
        >
          <Desktop aria-hidden />
          System
        </DropdownMenuRadioItem>
        <DropdownMenuRadioItem
          value={Theme.Light}
          className="cursor-pointer"
          onSelect={(event) => event.preventDefault()}
        >
          <Sun aria-hidden />
          Light
        </DropdownMenuRadioItem>
        <DropdownMenuRadioItem
          value={Theme.Dark}
          className="cursor-pointer"
          onSelect={(event) => event.preventDefault()}
        >
          <Moon aria-hidden />
          Dark
        </DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
    </>
  );
}

function SearchVisibilityItem({ isSearchable }: SearchVisibilityItemProps) {
  const [isVisible, setIsVisible] = useState(isSearchable);

  async function handleVisibilityChanged(nextIsVisible: boolean) {
    // Moved first and rolled back on failure: a checkbox that waits on a round
    // trip reads as broken, and the only cost of being wrong is one flick back.
    setIsVisible(nextIsVisible);

    // A dropped connection rejects instead of returning a failed result, so
    // both paths roll back.
    try {
      const result = await updateSearchVisibility({
        isSearchable: nextIsVisible,
      });
      setIsVisible(result.ok ? result.data : !nextIsVisible);
    } catch {
      setIsVisible(!nextIsVisible);
    }
  }

  return (
    <DropdownMenuCheckboxItem
      checked={isVisible}
      className="cursor-pointer"
      onCheckedChange={handleVisibilityChanged}
      onSelect={(event) => event.preventDefault()}
    >
      <MagnifyingGlass aria-hidden />
      Visible in company search
    </DropdownMenuCheckboxItem>
  );
}

function SignOutItem() {
  const router = useRouter();
  const [isSigningOut, startSignOut] = useTransition();

  function handleSignOut(event: Event) {
    // Kept open so the pending label stays in view until the redirect lands.
    event.preventDefault();
    startSignOut(async () => {
      await signOut();
      // Without the refresh, Next can serve a cached RSC payload that still
      // contains the signed-in dashboard — visible by pressing Back.
      router.replace(AppRoute.Login);
      router.refresh();
    });
  }

  return (
    <DropdownMenuItem
      className="cursor-pointer"
      disabled={isSigningOut}
      onSelect={handleSignOut}
    >
      <SignOut aria-hidden />
      {isSigningOut ? "Signing out…" : "Sign out"}
    </DropdownMenuItem>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The sidebar's bottom menu for theme, sign-out and, for candidates, search visibility. */
export function AccountMenu(props: AccountMenuProps) {
  const { isMobile, open } = useSidebar();
  const { account } = props;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="data-[state=open]:bg-sidebar-accent cursor-pointer"
            >
              <UserAvatar
                name={account.name}
                image={account.image}
                size={AvatarSize.Md}
              />
              <span className="grid min-w-0 flex-1 text-left leading-tight">
                <span className="truncate font-semibold">{account.name}</span>
                <span className="text-muted-foreground truncate font-mono text-xs">
                  {account.email}
                </span>
              </span>
              <CaretUpDown className="text-muted-foreground ml-auto" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-60"
            side={isMobile || open ? "top" : "right"}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuLabel className="text-muted-foreground truncate text-xs font-normal">
              Signed in as{" "}
              <span className="text-foreground font-semibold">{account.email}</span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <ThemeRadioGroup />
            {props.context === AppShellContext.Candidate ? (
              <>
                <DropdownMenuSeparator />
                <SearchVisibilityItem isSearchable={props.isSearchable} />
              </>
            ) : null}
            <DropdownMenuSeparator />
            <SignOutItem />
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
