import type { Metadata } from "next";
import { PipelinesPanel } from "@/app/org/[orgSlug]/pipelines/components/pipelines-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelinesPageProps = {
  params: Promise<{ orgSlug: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Pipelines · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Every hiring process the workspace is running. */
export default async function PipelinesPage({ params }: PipelinesPageProps) {
  const { orgSlug } = await params;

  return <PipelinesPanel orgSlug={orgSlug} />;
}
