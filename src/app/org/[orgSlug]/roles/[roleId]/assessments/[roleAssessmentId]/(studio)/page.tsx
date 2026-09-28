import type { Metadata } from "next";
import { RoleAssessmentEditorPanel } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/role-assessment-editor-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentPageProps = {
  params: Promise<{ orgSlug: string; roleId: string; roleAssessmentId: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Assessment · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** One role assessment: its prose, how the role gives it out, and what a candidate would read. */
export default async function RoleAssessmentPage({ params }: RoleAssessmentPageProps) {
  const { orgSlug, roleId, roleAssessmentId } = await params;

  return (
    <RoleAssessmentEditorPanel
      orgSlug={orgSlug}
      roleId={roleId}
      roleAssessmentId={roleAssessmentId}
    />
  );
}
