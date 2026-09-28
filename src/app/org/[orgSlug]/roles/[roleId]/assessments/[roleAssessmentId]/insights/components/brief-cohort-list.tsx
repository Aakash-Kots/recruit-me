"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, useState } from "react";
import { BriefCohortTable } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/insights/components/brief-cohort-table";
import { BRIEF_COHORT_SEGMENT_LABELS } from "@/lib/constants/assessments";
import type { AssessmentEval } from "@/lib/enums/assessment-evals";
import { BriefCohortSegment } from "@/lib/enums/assessments";
import { SegmentedControlSelection } from "@/lib/enums/segmented-control";
import { buildBriefInsightsSearchParams } from "@/lib/helpers/assessments/build-brief-insights-search-params";
import type { BriefCohortRow } from "@/lib/types/assessment-evals";
import type { BriefInsightsUrlState } from "@/lib/types/assessments";
import { ListBox } from "@/shared-components/list-box";
import { SegmentedControl } from "@/shared-components/segmented-control";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefCohortListProps = {
  orgSlug: string;
  initialUrlState: BriefInsightsUrlState;
  collectedRows: BriefCohortRow[];
  evalColumns: readonly AssessmentEval[];
  hasVersionColumn: boolean;
  serverNow: Date;
  segmentCounts: Record<BriefCohortSegment, number>;
  /** The In progress and Didn't finish rows, rendered on the server. */
  inProgressList: ReactNode;
  didNotFinishList: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Keyed by version where it renders, so a version change remounts this with the
// new URL state rather than writing a stale version back through replaceState.
/** The brief's assessments split into Collected, In progress and Didn't finish, one segment at a time. */
export function BriefCohortList({
  orgSlug,
  initialUrlState,
  collectedRows,
  evalColumns,
  hasVersionColumn,
  serverNow,
  segmentCounts,
  inProgressList,
  didNotFinishList,
}: BriefCohortListProps) {
  const pathname = usePathname();
  const [urlState, setUrlState] = useState(initialUrlState);
  const segment =
    urlState.segment ??
    (segmentCounts[BriefCohortSegment.Collected] > 0
      ? BriefCohortSegment.Collected
      : BriefCohortSegment.InProgress);

  // replaceState rather than router.replace: the page reads its search params,
  // so a router navigation would reload the whole cohort on every click.
  function updateUrlState(nextUrlState: BriefInsightsUrlState) {
    setUrlState(nextUrlState);
    const nextSearch = buildBriefInsightsSearchParams(nextUrlState);
    window.history.replaceState(
      null,
      "",
      nextSearch.length === 0 ? pathname : `${pathname}?${nextSearch}`,
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <SegmentedControl
        selection={SegmentedControlSelection.Single}
        ariaLabel="Assessments shown"
        value={segment}
        onValueChange={(nextSegment) =>
          updateUrlState({ ...urlState, segment: nextSegment })
        }
        options={Object.values(BriefCohortSegment).map((entry) => ({
          value: entry,
          label: BRIEF_COHORT_SEGMENT_LABELS[entry],
          count: segmentCounts[entry],
        }))}
      />

      {segment === BriefCohortSegment.Collected ? (
        <ListBox>
          {collectedRows.length === 0 ? (
            <p className="text-muted-foreground p-4 text-sm">
              Nothing collected yet.
            </p>
          ) : (
            <BriefCohortTable
              orgSlug={orgSlug}
              rows={collectedRows}
              columns={evalColumns}
              sort={urlState.sort}
              onSortChange={(sort) => updateUrlState({ ...urlState, sort })}
              hasVersionColumn={hasVersionColumn}
              collectedCount={segmentCounts[BriefCohortSegment.Collected]}
              serverNow={serverNow}
            />
          )}
        </ListBox>
      ) : segment === BriefCohortSegment.InProgress ? (
        inProgressList
      ) : (
        didNotFinishList
      )}
    </div>
  );
}
