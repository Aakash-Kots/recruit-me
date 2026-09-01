import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { GithubLogo } from "@phosphor-icons/react/ssr";
import { AppRoute } from "@/lib/enums/routes";
import { getUser } from "@/server/auth";
import { ThemeToggle } from "@/shared-components/theme-toggle";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthLayoutProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Guest-only shell for /login and /signup. */
export default async function AuthLayout({ children }: AuthLayoutProps) {
  // The middleware only sees whether a cookie exists. This read is what can
  // tell a live session from an expired one, so the bounce belongs here.
  if (await getUser()) redirect(AppRoute.Dashboard);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex h-14 items-center justify-between px-6">
        <Link
          href={AppRoute.Landing}
          className="flex cursor-pointer items-center gap-2 font-mono text-sm font-semibold tracking-tight"
        >
          <GithubLogo weight="fill" className="text-primary size-5" />
          recruit-me
        </Link>
        <ThemeToggle />
      </header>

      <main className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}
