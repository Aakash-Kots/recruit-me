import type { Metadata } from "next";
import { CandidatePersonPanel } from "@/app/org/[orgSlug]/candidates/[candidateProfileId]/components/candidate-person-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidatePersonPageProps = {
  params: Promise<{ orgSlug: string; candidateProfileId: string }>;
  searchParams: Promise<{ assessment?: string | string[] }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Candidate · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** One tracked person: their assessments' analytics, their roles, and their resume. */
export default async function CandidatePersonPage({
  params,
  searchParams,
}: CandidatePersonPageProps) {
  const [{ orgSlug, candidateProfileId }, { assessment }] = await Promise.all([
    params,
    searchParams,
  ]);

  return (
    <CandidatePersonPanel
      orgSlug={orgSlug}
      candidateProfileId={candidateProfileId}
      requestedAssessmentId={Array.isArray(assessment) ? assessment[0] : assessment}
    />
  );
}
