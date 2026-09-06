import type { Metadata } from "next";
import { AssessmentDetailPanel } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentDetailPageProps = {
  params: Promise<{ orgSlug: string; assessmentId: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Assessment · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** One assessment as the workspace sees it. */
export default async function AssessmentDetailPage({
  params,
}: AssessmentDetailPageProps) {
  const { orgSlug, assessmentId } = await params;

  return (
    <AssessmentDetailPanel orgSlug={orgSlug} assessmentId={assessmentId} />
  );
}
