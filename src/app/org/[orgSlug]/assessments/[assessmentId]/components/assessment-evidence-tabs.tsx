"use client";

import {
  ChartBar,
  ChatsCircle,
  FileText,
  type Icon,
  Pulse,
  Sparkle,
  TerminalWindow,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useAssessmentDetailUrlState } from "@/hooks/use-assessment-detail-url-state";
import { ASSESSMENT_EVIDENCE_TAB_LABELS } from "@/lib/constants/assessments";
import { AssessmentEvidenceTab } from "@/lib/enums/assessments";
import { ListBoxHeaderVariant, ListBoxTabKind } from "@/lib/enums/list-box";
import type { ListBoxTabItem } from "@/lib/types/list-box";
import {
  ListBox,
  ListBoxHeader,
  ListBoxTabs,
} from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One tab's already-rendered contents. */
type EvidencePanel = {
  tab: AssessmentEvidenceTab;
  count?: number;
  content: ReactNode;
};

type AssessmentEvidenceTabsProps = {
  /** Only tabs with something to show, in display order. */
  panels: EvidencePanel[];
  /** The raw session-event log, or null when the environment records none. */
  eventsHref: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EVIDENCE_TAB_ICONS: Record<AssessmentEvidenceTab, Icon> = {
  [AssessmentEvidenceTab.Transcripts]: ChatsCircle,
  [AssessmentEvidenceTab.Prompts]: Sparkle,
  [AssessmentEvidenceTab.Terminal]: TerminalWindow,
  [AssessmentEvidenceTab.Brief]: FileText,
  [AssessmentEvidenceTab.Signals]: ChartBar,
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Panels are rendered on the server and only the active one is mounted, so the
// transcript and terminal viewers fetch nothing until their tab is opened. The
// open tab lives in the URL, so a link from the overview can land on a given row.
/** The raw evidence behind the overview's sections, one tab per source. */
export function AssessmentEvidenceTabs({
  panels,
  eventsHref,
}: AssessmentEvidenceTabsProps) {
  const { evidenceTab, selectEvidenceTab } = useAssessmentDetailUrlState();
  const activePanel =
    panels.find((panel) => panel.tab === evidenceTab) ?? panels[0];

  const tabItems: ListBoxTabItem[] = [
    ...panels.map((panel): ListBoxTabItem => ({
      kind: ListBoxTabKind.Button,
      label: ASSESSMENT_EVIDENCE_TAB_LABELS[panel.tab],
      count: panel.count,
      onSelect: () => selectEvidenceTab(panel.tab),
      isActive: panel.tab === activePanel?.tab,
      icon: EVIDENCE_TAB_ICONS[panel.tab],
    })),
    ...(eventsHref === null
      ? []
      : [
          {
            kind: ListBoxTabKind.Link,
            label: "Events",
            href: eventsHref,
            isActive: false,
            icon: Pulse,
          } satisfies ListBoxTabItem,
        ]),
  ];

  return (
    <ListBox>
      <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
        <div className="-mx-1 overflow-x-auto px-1">
          <ListBoxTabs items={tabItems} />
        </div>
      </ListBoxHeader>
      <div className="flex min-w-0 flex-col gap-4 px-4 py-4">
        {activePanel?.content}
      </div>
    </ListBox>
  );
}
