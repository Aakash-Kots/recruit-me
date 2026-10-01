import { RoleAssessmentView } from "@/lib/enums/assessments";
import { buildOrgRoleAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type { SectionTabItem } from "@/lib/types/app-shell";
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
  /** Managers only: a member can't open the editor, so its tab is left out. */
  canEdit: boolean;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The Assessment · Candidates · Insights tab strip under a role assessment's page header. */
export function RoleAssessmentSectionTabs({
  orgSlug,
  roleId,
  roleAssessmentId,
  sentCount,
  canEdit,
}: RoleAssessmentSectionTabsProps) {
  const route = { slug: orgSlug, roleId, roleAssessmentId };
  const items: SectionTabItem[] = [
    ...(canEdit
      ? [
          {
            label: "Assessment",
            href: buildOrgRoleAssessmentRoute(route),
            count: null,
          },
        ]
      : []),
    {
      label: "Candidates",
      href: buildOrgRoleAssessmentRoute({
        ...route,
        view: RoleAssessmentView.Candidates,
      }),
      // The tab splits the role's candidates into sent and not sent, and counts each itself.
      count: null,
    },
    {
      label: "Insights",
      href: buildOrgRoleAssessmentRoute({
        ...route,
        view: RoleAssessmentView.Insights,
      }),
      count: sentCount,
    },
  ];

  return <SectionTabs label="Assessment" items={items} />;
}
