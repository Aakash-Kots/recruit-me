import type { Metadata } from "next";
import { OrgOverviewPanel } from "@/app/org/[orgSlug]/(overview)/components/org-overview-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OrgOverviewPageProps = {
  params: Promise<{ orgSlug: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Overview · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** The workspace's front door: what needs doing, and where everything stands. */
export default async function OrgOverviewPage({ params }: OrgOverviewPageProps) {
  const { orgSlug } = await params;

  return <OrgOverviewPanel orgSlug={orgSlug} />;
}
