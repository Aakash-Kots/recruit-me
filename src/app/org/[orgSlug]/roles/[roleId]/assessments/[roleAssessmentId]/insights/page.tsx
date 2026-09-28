import type { Metadata } from "next";
import { RoleAssessmentInsightsPanel } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/insights/components/role-assessment-insights-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchParamValue = string | string[] | undefined;

type RoleAssessmentInsightsPageProps = {
  params: Promise<{ orgSlug: string; roleId: string; roleAssessmentId: string }>;
  searchParams: Promise<{
    version?: SearchParamValue;
    segment?: SearchParamValue;
    sort?: SearchParamValue;
  }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Assessment insights · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** How one role assessment is performing: who it reached, how they did, and the list of them. */
export default async function RoleAssessmentInsightsPage({
  params,
  searchParams,
}: RoleAssessmentInsightsPageProps) {
  const [{ orgSlug, roleId, roleAssessmentId }, { version, segment, sort }] = await Promise.all([
    params,
    searchParams,
  ]);

  return (
    <RoleAssessmentInsightsPanel
      orgSlug={orgSlug}
      roleId={roleId}
      roleAssessmentId={roleAssessmentId}
      rawSearchParams={{
        version: Array.isArray(version) ? version[0] : version,
        segment: Array.isArray(segment) ? segment[0] : segment,
        sort: Array.isArray(sort) ? sort[0] : sort,
      }}
    />
  );
}
