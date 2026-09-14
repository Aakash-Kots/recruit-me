import type { Metadata } from "next";
import { PipelinesPanel } from "@/app/org/[orgSlug]/pipelines/components/pipelines-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelinesPageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ status?: string | string[] }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Pipelines · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Every hiring process the workspace is running. */
export default async function PipelinesPage({
  params,
  searchParams,
}: PipelinesPageProps) {
  const [{ orgSlug }, { status }] = await Promise.all([params, searchParams]);

  return (
    <PipelinesPanel
      orgSlug={orgSlug}
      rawStatus={Array.isArray(status) ? status[0] : status}
    />
  );
}
