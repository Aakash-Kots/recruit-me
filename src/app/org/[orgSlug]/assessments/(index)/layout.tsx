import type { ReactNode } from "react";
import { CreateBriefForm } from "@/app/org/[orgSlug]/assessments/components/create-brief-form";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { OrgAssessmentsTab, OrgSection } from "@/lib/enums/organizations";
import { buildOrgRoute, buildOrgTabRoute } from "@/lib/helpers/routes/build-org-route";
import type { SectionTabItem } from "@/lib/types/app-shell";
import { requireWorkspace } from "@/server/organizations";
import { countAssessmentTabs } from "@/server/services/assessments/count-assessment-tabs";
import { PageHeader } from "@/shared-components/page-header";
import { SectionTabs } from "@/shared-components/section-tabs";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentsIndexLayoutProps = {
  children: ReactNode;
  params: Promise<{ orgSlug: string }>;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A route group, so the tabs frame the two lists but not an assessment's own
// page or a brief's editor, which sit beside it.
/** The Assessments header, its New brief action, and the Issued · Briefs tabs. */
export default async function AssessmentsIndexLayout({
  children,
  params,
}: AssessmentsIndexLayoutProps) {
  const { orgSlug } = await params;
  const workspace = await requireWorkspace(orgSlug);
  const slug = workspace.organizationSlug;
  const counts = await countAssessmentTabs({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  });
  const tabs: SectionTabItem[] = [
    {
      label: "Issued",
      href: buildOrgRoute({ slug, section: OrgSection.Assessments }),
      count: counts.issuedCount,
    },
    {
      label: "Briefs",
      href: buildOrgTabRoute({
        slug,
        section: OrgSection.Assessments,
        tab: OrgAssessmentsTab.Briefs,
      }),
      count: counts.briefCount,
    },
  ];

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        title="Assessments"
        actions={
          ORGANIZATION_MANAGER_ROLES.includes(workspace.role) ? (
            <CreateBriefForm
              organizationId={workspace.organizationId}
              orgSlug={slug}
            />
          ) : undefined
        }
        tabs={<SectionTabs label="Assessment sections" items={tabs} />}
      />
      {children}
    </div>
  );
}
