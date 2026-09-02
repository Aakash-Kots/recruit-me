import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { GithubLogo } from "@phosphor-icons/react/ssr";
import { SignOutButton } from "@/app/dashboard/components/sign-out-button";
import { AppRoute } from "@/lib/enums/routes";
import { getUser } from "@/server/auth";
import { ThemeToggle } from "@/shared-components/theme-toggle";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DashboardLayoutProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Signed-in shell: the authoritative auth gate plus the top bar. */
export default async function DashboardLayout({
  children,
}: DashboardLayoutProps) {
  // The middleware only proves a cookie was sent; this proves it resolves.
  if (!(await getUser())) redirect(AppRoute.Login);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-border/60 bg-background/70 sticky top-0 z-50 border-b backdrop-blur-md">
        <nav className="mx-auto flex h-14 max-w-4xl items-center justify-between px-6">
          <Link
            href={AppRoute.Dashboard}
            className="flex cursor-pointer items-center gap-2 font-mono text-sm font-semibold tracking-tight"
          >
            <GithubLogo weight="fill" className="text-primary size-5" />
            recruit-me
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href={AppRoute.Search}
              className="text-muted-foreground hover:text-foreground cursor-pointer px-2 text-sm transition-colors"
            >
              Search
            </Link>
            <ThemeToggle />
            <SignOutButton />
          </div>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        {children}
      </main>
    </div>
  );
}
