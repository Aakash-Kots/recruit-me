import { RoleAssessmentView } from "@/lib/enums/assessments";
import { buildOrgRoleAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import { SectionTabs } from "@/shared-components/section-tabs";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentSectionTabsProps = {
  orgSlug: string;
  roleId: string;
  roleAssessmentId: string;
  /** Every attempt sent from the role assessment, at any version. */
  sentCount: number;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Managers only: a member can't open the editor, and a strip of one tab is noise.
/** The Assessment · Insights tab strip under a role assessment's page header. */
export function RoleAssessmentSectionTabs({
  orgSlug,
  roleId,
  roleAssessmentId,
  sentCount,
}: RoleAssessmentSectionTabsProps) {
  return (
    <SectionTabs
      label="Assessment"
      items={[
        {
          label: "Assessment",
          href: buildOrgRoleAssessmentRoute({ slug: orgSlug, roleId, roleAssessmentId }),
          count: null,
        },
        {
          label: "Insights",
          href: buildOrgRoleAssessmentRoute({
            slug: orgSlug,
            roleId,
            roleAssessmentId,
            view: RoleAssessmentView.Insights,
          }),
          count: sentCount,
        },
      ]}
    />
  );
}
