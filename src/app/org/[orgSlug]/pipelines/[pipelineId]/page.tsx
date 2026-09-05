import type { Metadata } from "next";
import { PipelineBoardPanel } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/components/pipeline-board-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelineBoardPageProps = {
  params: Promise<{ orgSlug: string; pipelineId: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Pipeline · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** One pipeline's board: every stage and who is standing in it. */
export default async function PipelineBoardPage({
  params,
}: PipelineBoardPageProps) {
  const { orgSlug, pipelineId } = await params;

  return <PipelineBoardPanel orgSlug={orgSlug} pipelineId={pipelineId} />;
}
