import type { ReactNode } from "react";
import { requireUser } from "@/server/auth";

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
  // The middleware only proves a cookie was sent; this proves it resolves, and a
  // stale one returns the reader to login with their destination kept.
  await requireUser();
  return children;
}
