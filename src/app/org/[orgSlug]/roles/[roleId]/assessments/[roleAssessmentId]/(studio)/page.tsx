import type { Metadata } from "next";
import { RoleAssessmentEditorPanel } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/role-assessment-editor-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentPageProps = {
  params: Promise<{
    orgSlug: string;
    roleId: string;
    roleAssessmentId: string;
  }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Assessment · Telos" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** One role assessment, open in the setup flow to edit and publish. */
export default async function RoleAssessmentPage({
  params,
}: RoleAssessmentPageProps) {
  const { orgSlug, roleId, roleAssessmentId } = await params;

  return (
    <RoleAssessmentEditorPanel
      orgSlug={orgSlug}
      roleId={roleId}
      roleAssessmentId={roleAssessmentId}
    />
  );
}
