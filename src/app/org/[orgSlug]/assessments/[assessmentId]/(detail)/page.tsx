import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AssessmentDetailPanel } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-panel";
import {
  ASSESSMENT_DETAIL_SECTION_PARAM,
  ASSESSMENT_EVAL_PARAM,
} from "@/lib/constants/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { AssessmentDetailSection } from "@/lib/enums/assessments";
import { buildOrgAssessmentEvalRoute } from "@/lib/helpers/routes/build-org-route";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentDetailPageProps = {
  params: Promise<{ orgSlug: string; assessmentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Assessment · Kismet" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

// Evals used to open in a side sheet, so links shared back then still land on
// the eval they named, in the inspector, without the sheet param.
/** One assessment as the workspace sees it: eval tiles above the answer board. */
export default async function AssessmentDetailPage({
  params,
  searchParams,
}: AssessmentDetailPageProps) {
  const { orgSlug, assessmentId } = await params;
  const query = await searchParams;
  const requestedEval =
    Object.values(AssessmentEval).find(
      (entry) => entry === query[ASSESSMENT_EVAL_PARAM],
    ) ?? null;
  if (
    query[ASSESSMENT_DETAIL_SECTION_PARAM] === AssessmentDetailSection.Evals &&
    requestedEval !== null
  ) {
    redirect(
      buildOrgAssessmentEvalRoute({
        slug: orgSlug,
        assessmentId,
        eval: requestedEval,
      }),
    );
  }

  return (
    <AssessmentDetailPanel orgSlug={orgSlug} assessmentId={assessmentId} />
  );
}
