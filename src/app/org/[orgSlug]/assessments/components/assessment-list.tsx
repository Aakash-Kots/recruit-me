"use client";

import { Archive, Pulse } from "@phosphor-icons/react";
import { useState } from "react";
import { AssessmentListCard } from "@/app/org/[orgSlug]/assessments/components/assessment-list-card";
import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import { ListBoxTabKind } from "@/lib/enums/list-box";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type { ListBoxTabItem } from "@/lib/types/list-box";
import { AssessmentCardGrid } from "@/shared-components/assessment-card";
import { ListBoxTabs } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentListProps = {
  orgSlug: string;
  assessments: AssessmentSummary[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Submitted counts as live: it is waiting on the workspace's review, not over.
/** The workspace's issued assessments as cards, split Live and Closed on the client. */
export function AssessmentList({ orgSlug, assessments }: AssessmentListProps) {
  const [isShowingClosed, setIsShowingClosed] = useState(false);

  const closed = assessments.filter((assessment) =>
    ASSESSMENT_TERMINAL_STATUSES.includes(assessment.status),
  );
  const live = assessments.filter(
    (assessment) => !ASSESSMENT_TERMINAL_STATUSES.includes(assessment.status),
  );
  const visibleAssessments = isShowingClosed ? closed : live;

  const tabItems: ListBoxTabItem[] = [
    {
      kind: ListBoxTabKind.Button,
      label: "Live",
      count: live.length,
      isActive: !isShowingClosed,
      icon: Pulse,
      onSelect: () => setIsShowingClosed(false),
    },
    {
      kind: ListBoxTabKind.Button,
      label: "Closed",
      count: closed.length,
      isActive: isShowingClosed,
      icon: Archive,
      onSelect: () => setIsShowingClosed(true),
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <ListBoxTabs items={tabItems} />

      {visibleAssessments.length === 0 ? (
        <p className="border-border text-muted-foreground rounded-xl border border-dashed px-4 py-6 text-center text-sm">
          {isShowingClosed ? "No closed assessments" : "No live assessments"}
        </p>
      ) : (
        <AssessmentCardGrid>
          {visibleAssessments.map((assessment) => (
            <AssessmentListCard
              key={assessment.id}
              orgSlug={orgSlug}
              assessment={assessment}
              hasBriefTitle
            />
          ))}
        </AssessmentCardGrid>
      )}
    </div>
  );
}
