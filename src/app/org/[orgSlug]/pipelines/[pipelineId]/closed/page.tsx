import type { Metadata } from "next";
import { ClosedLeadsPanel } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/closed/components/closed-leads-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClosedLeadsPageProps = {
  params: Promise<{ orgSlug: string; pipelineId: string }>;
  searchParams: Promise<{ status?: string | string[] }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Closed leads · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** The people whose run through this pipeline has ended. */
export default async function ClosedLeadsPage({
  params,
  searchParams,
}: ClosedLeadsPageProps) {
  const [{ orgSlug, pipelineId }, { status }] = await Promise.all([
    params,
    searchParams,
  ]);

  return (
    <ClosedLeadsPanel
      orgSlug={orgSlug}
      pipelineId={pipelineId}
      rawStatus={Array.isArray(status) ? status[0] : status}
    />
  );
}
