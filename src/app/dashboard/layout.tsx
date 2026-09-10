import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AppRoute } from "@/lib/enums/routes";
import { getUser } from "@/server/auth";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DashboardLayoutProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Signed-in boundary for every /dashboard route; each route group brings its own frame. */
export default async function DashboardLayout({
  children,
}: DashboardLayoutProps) {
  // The middleware only proves a cookie was sent; this proves it resolves.
  if (!(await getUser())) redirect(AppRoute.Login);
  return children;
}
