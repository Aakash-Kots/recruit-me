import type { Metadata } from "next";
import { BriefInsightsPanel } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/insights/components/brief-insights-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchParamValue = string | string[] | undefined;

type BriefInsightsPageProps = {
  params: Promise<{ orgSlug: string; briefId: string }>;
  searchParams: Promise<{
    version?: SearchParamValue;
    segment?: SearchParamValue;
    sort?: SearchParamValue;
  }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Brief insights · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** How one brief is performing: who it reached, how they did, and the list of them. */
export default async function BriefInsightsPage({
  params,
  searchParams,
}: BriefInsightsPageProps) {
  const [{ orgSlug, briefId }, { version, segment, sort }] = await Promise.all([
    params,
    searchParams,
  ]);

  return (
    <BriefInsightsPanel
      orgSlug={orgSlug}
      briefId={briefId}
      rawSearchParams={{
        version: Array.isArray(version) ? version[0] : version,
        segment: Array.isArray(segment) ? segment[0] : segment,
        sort: Array.isArray(sort) ? sort[0] : sort,
      }}
    />
  );
}
