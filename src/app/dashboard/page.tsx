import type { Metadata } from "next";
import { DashboardView } from "@/app/dashboard/components/dashboard-view";
import { resolveOAuthErrorMessage } from "@/lib/helpers/auth/resolve-oauth-error-message";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DashboardPageProps = {
  searchParams: Promise<{ error?: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = {
  title: "Dashboard · recruit-me",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Signed-in overview. The layout gates access; this only routes params. */
export default async function DashboardPage({
  searchParams,
}: DashboardPageProps) {
  const { error } = await searchParams;

  return <DashboardView callbackErrorMessage={resolveOAuthErrorMessage(error)} />;
}
