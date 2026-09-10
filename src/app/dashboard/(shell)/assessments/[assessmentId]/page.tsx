import type { Metadata } from "next";
import { CandidateAssessmentPanel } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/candidate-assessment-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentPageProps = {
  params: Promise<{ assessmentId: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Assessment · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** One of the candidate's assessments; the layout gates access. */
export default async function AssessmentPage({ params }: AssessmentPageProps) {
  const { assessmentId } = await params;
  return <CandidateAssessmentPanel assessmentId={assessmentId} />;
}
