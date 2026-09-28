import type { Metadata } from "next";
import { ConnectedAppsPanel } from "@/app/org/[orgSlug]/settings/components/connected-apps-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ConnectedAppsPageProps = {
  params: Promise<{ orgSlug: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = {
  title: "Connected apps · Settings · recruit-me",
};

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** The MCP hosts, like Claude Code, connected to the workspace, and how to connect one. */
export default async function ConnectedAppsPage({
  params,
}: ConnectedAppsPageProps) {
  const { orgSlug } = await params;

  return <ConnectedAppsPanel orgSlug={orgSlug} />;
}
