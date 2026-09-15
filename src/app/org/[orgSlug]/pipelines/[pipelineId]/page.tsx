import type { Metadata } from "next";
import { PipelineBoardPanel } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/components/pipeline-board-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchParamValue = string | string[] | undefined;

type PipelineBoardPageProps = {
  params: Promise<{ orgSlug: string; pipelineId: string }>;
  searchParams: Promise<{
    view?: SearchParamValue;
    stage?: SearchParamValue;
    lang?: SearchParamValue;
    q?: SearchParamValue;
    sort?: SearchParamValue;
  }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Pipeline · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** One pipeline's active leads, as a List or a Board. */
export default async function PipelineBoardPage({
  params,
  searchParams,
}: PipelineBoardPageProps) {
  const [{ orgSlug, pipelineId }, { view, stage, lang, q, sort }] =
    await Promise.all([params, searchParams]);

  return (
    <PipelineBoardPanel
      orgSlug={orgSlug}
      pipelineId={pipelineId}
      rawSearchParams={{
        view: Array.isArray(view) ? view[0] : view,
        stage: Array.isArray(stage) ? stage[0] : stage,
        lang: Array.isArray(lang) ? lang[0] : lang,
        query: Array.isArray(q) ? q[0] : q,
        sort: Array.isArray(sort) ? sort[0] : sort,
      }}
    />
  );
}
