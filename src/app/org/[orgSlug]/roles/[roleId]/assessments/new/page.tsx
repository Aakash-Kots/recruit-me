import type { Metadata } from "next";
import { NewRoleAssessmentPanel } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/new/components/new-role-assessment-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type NewRoleAssessmentPageProps = {
  params: Promise<{ orgSlug: string; roleId: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "New assessment · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Sets up a new assessment on a role, a step at a time, before its brief is written. */
export default async function NewRoleAssessmentPage({ params }: NewRoleAssessmentPageProps) {
  const { orgSlug, roleId } = await params;

  return <NewRoleAssessmentPanel orgSlug={orgSlug} roleId={roleId} />;
}
