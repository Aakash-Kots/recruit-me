import type { Metadata } from "next";
import { CandidateAssessmentsPanel } from "@/app/dashboard/(shell)/assessments/components/candidate-assessments-panel";
import { toAssessmentListState } from "@/lib/helpers/assessments/to-assessment-list-state";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentsPageProps = {
  searchParams: Promise<{ state?: string | string[] }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Assessments · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** The assessments businesses have invited you to; the layout gates access. */
export default async function AssessmentsPage({
  searchParams,
}: AssessmentsPageProps) {
  const { state } = await searchParams;

  return <CandidateAssessmentsPanel listState={toAssessmentListState(state)} />;
}
