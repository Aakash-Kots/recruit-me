import type { Metadata } from "next";
import { WorkspaceOverview } from "@/app/org/[orgSlug]/components/workspace-overview";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OrgOverviewPageProps = {
  params: Promise<{ orgSlug: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Workspace · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** The workspace's front door; the layout gates access. */
export default async function OrgOverviewPage({ params }: OrgOverviewPageProps) {
  const { orgSlug } = await params;

  return <WorkspaceOverview orgSlug={orgSlug} />;
}
