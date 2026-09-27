import { BriefView } from "@/lib/enums/assessments";
import { buildOrgBriefRoute } from "@/lib/helpers/routes/build-org-route";
import { SectionTabs } from "@/shared-components/section-tabs";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefSectionTabsProps = {
  orgSlug: string;
  briefId: string;
  /** Every assessment sent from the brief, at any version. */
  sentCount: number;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Managers only: a member can't open the editor, and a strip of one tab is noise.
/** The Brief · Insights tab strip under a brief's page header. */
export function BriefSectionTabs({ orgSlug, briefId, sentCount }: BriefSectionTabsProps) {
  return (
    <SectionTabs
      label="Brief"
      items={[
        {
          label: "Brief",
          href: buildOrgBriefRoute({ slug: orgSlug, briefId }),
          count: null,
        },
        {
          label: "Insights",
          href: buildOrgBriefRoute({ slug: orgSlug, briefId, view: BriefView.Insights }),
          count: sentCount,
        },
      ]}
    />
  );
}
