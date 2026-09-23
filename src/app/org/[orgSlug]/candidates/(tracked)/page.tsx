import type { Metadata } from "next";
import { CandidatesPanel } from "@/app/org/[orgSlug]/candidates/components/candidates-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchParamValue = string | string[] | undefined;

type CandidatesPageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{
    scope?: SearchParamValue;
    pipeline?: SearchParamValue;
    stage?: SearchParamValue;
    q?: SearchParamValue;
  }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Candidates · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Everyone the workspace holds a lead on, one row per person. */
export default async function CandidatesPage({
  params,
  searchParams,
}: CandidatesPageProps) {
  const [{ orgSlug }, { scope, pipeline, stage, q }] = await Promise.all([
    params,
    searchParams,
  ]);

  return (
    <CandidatesPanel
      orgSlug={orgSlug}
      rawSearchParams={{
        scope: Array.isArray(scope) ? scope[0] : scope,
        pipeline: Array.isArray(pipeline) ? pipeline[0] : pipeline,
        stage: Array.isArray(stage) ? stage[0] : stage,
        query: Array.isArray(q) ? q[0] : q,
      }}
    />
  );
}
