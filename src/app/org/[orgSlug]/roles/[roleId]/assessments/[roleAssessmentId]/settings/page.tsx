import type { Metadata } from "next";
import { RoleAssessmentSettingsPanel } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/settings/components/role-assessment-settings-panel";
import type { RoleAssessmentSettingsRawSearchParams } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentSettingsPageProps = {
  params: Promise<{ orgSlug: string; roleId: string; roleAssessmentId: string }>;
  searchParams: Promise<RoleAssessmentSettingsRawSearchParams>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Assessment settings · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** How a role gives out one of its assessments, edited a step at a time. */
export default async function RoleAssessmentSettingsPage({
  params,
  searchParams,
}: RoleAssessmentSettingsPageProps) {
  const [{ orgSlug, roleId, roleAssessmentId }, rawSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);

  return (
    <RoleAssessmentSettingsPanel
      orgSlug={orgSlug}
      roleId={roleId}
      roleAssessmentId={roleAssessmentId}
      searchParams={rawSearchParams}
    />
  );
}
