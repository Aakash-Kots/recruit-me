import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AppRoute } from "@/lib/enums/routes";
import { getUser } from "@/server/auth";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthLayoutProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// No header, no logo, no theme toggle: the terminal is the whole page, and
// chrome around it would frame it as one widget among several.
/** Guest-only shell for /login and /signup. */
export default async function AuthLayout({ children }: AuthLayoutProps) {
  // The middleware only sees whether a cookie exists. This read is what can
  // tell a live session from an expired one, so the bounce belongs here.
  if (await getUser()) redirect(AppRoute.Dashboard);

  return (
    // Top-aligned rather than centred: the terminal grows a field at a time,
    // and centring would slide the whole flow up on every answer.
    <main className="flex min-h-screen justify-center px-6 py-24">
      <div className="w-full max-w-xl">{children}</div>
    </main>
  );
}
