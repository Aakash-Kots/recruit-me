import type { Metadata } from "next";
import { RoleAssessmentCandidatesPanel } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/candidates/components/role-assessment-candidates-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentCandidatesPageProps = {
  params: Promise<{
    orgSlug: string;
    roleId: string;
    roleAssessmentId: string;
  }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Assessment candidates · Telos" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Who on the role has been sent one role assessment, and a Send for everyone else. */
export default async function RoleAssessmentCandidatesPage({
  params,
}: RoleAssessmentCandidatesPageProps) {
  const { orgSlug, roleId, roleAssessmentId } = await params;

  return (
    <RoleAssessmentCandidatesPanel
      orgSlug={orgSlug}
      roleId={roleId}
      roleAssessmentId={roleAssessmentId}
    />
  );
}
