import type { ReactNode } from "react";
import { OrgCandidatesTab, OrgSection } from "@/lib/enums/organizations";
import { buildOrgRoute, buildOrgTabRoute } from "@/lib/helpers/routes/build-org-route";
import type { SectionTabItem } from "@/lib/types/app-shell";
import { requireWorkspace } from "@/server/organizations";
import { countActiveCandidates } from "@/server/services/candidates/count-active-candidates";
import { PageHeader } from "@/shared-components/page-header";
import { SectionTabs } from "@/shared-components/section-tabs";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidatesIndexLayoutProps = {
  children: ReactNode;
  params: Promise<{ orgSlug: string }>;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A route group, so the tabs frame the two lists but not a candidate's own page,
// which sits beside it.
/** The Candidates header and its Tracked · Search tabs. */
export default async function CandidatesIndexLayout({
  children,
  params,
}: CandidatesIndexLayoutProps) {
  const { orgSlug } = await params;
  const workspace = await requireWorkspace(orgSlug);
  const slug = workspace.organizationSlug;
  const trackedCount = await countActiveCandidates({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  });
  const tabs: SectionTabItem[] = [
    {
      label: "Tracked",
      href: buildOrgRoute({ slug, section: OrgSection.Candidates }),
      count: trackedCount,
    },
    {
      label: "Search",
      href: buildOrgTabRoute({
        slug,
        section: OrgSection.Candidates,
        tab: OrgCandidatesTab.Search,
      }),
      count: null,
    },
  ];

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        title="Candidates"
        tabs={<SectionTabs label="Candidate sections" items={tabs} />}
      />
      {children}
    </div>
  );
}
