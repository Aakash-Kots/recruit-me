import type { Metadata } from "next";
import { CandidateAssessmentsPanel } from "@/app/dashboard/(shell)/assessments/components/candidate-assessments-panel";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Assessments · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** The assessments businesses have invited you to; the layout gates access. */
export default function AssessmentsPage() {
  return <CandidateAssessmentsPanel />;
}
