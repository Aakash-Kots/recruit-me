import type { Metadata } from "next";
import { CallsPanel } from "@/app/org/[orgSlug]/calls/components/calls-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CallsPageProps = {
  params: Promise<{ orgSlug: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Calls · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Every conversation this workspace has booked, across all its pipelines. */
export default async function CallsPage({ params }: CallsPageProps) {
  const { orgSlug } = await params;

  return <CallsPanel orgSlug={orgSlug} />;
}
