import type { Metadata } from "next";
import { PipelineSettingsPanel } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/settings/components/pipeline-settings-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelineSettingsPageProps = {
  params: Promise<{ orgSlug: string; pipelineId: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Pipeline settings · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** The pipeline's own details and the stages it runs people through. */
export default async function PipelineSettingsPage({
  params,
}: PipelineSettingsPageProps) {
  const { orgSlug, pipelineId } = await params;

  return <PipelineSettingsPanel orgSlug={orgSlug} pipelineId={pipelineId} />;
}
