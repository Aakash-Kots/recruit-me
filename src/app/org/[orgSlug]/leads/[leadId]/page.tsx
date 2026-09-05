import type { Metadata } from "next";
import { LeadDetailPanel } from "@/app/org/[orgSlug]/leads/[leadId]/components/lead-detail-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LeadPageProps = {
  params: Promise<{ orgSlug: string; leadId: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Lead · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** One person in one pipeline: who they are, what happened, what was said. */
export default async function LeadPage({ params }: LeadPageProps) {
  const { orgSlug, leadId } = await params;

  return <LeadDetailPanel orgSlug={orgSlug} leadId={leadId} />;
}
