import type { Metadata } from "next";
import { RoleCandidateDetailPanel } from "@/app/org/[orgSlug]/role-candidates/[roleCandidateId]/components/role-candidate-detail-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleCandidatePageProps = {
  params: Promise<{ orgSlug: string; roleCandidateId: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Candidate · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** One person in one role: who they are, what happened, what was said. */
export default async function RoleCandidatePage({ params }: RoleCandidatePageProps) {
  const { orgSlug, roleCandidateId } = await params;

  return <RoleCandidateDetailPanel orgSlug={orgSlug} roleCandidateId={roleCandidateId} />;
}
