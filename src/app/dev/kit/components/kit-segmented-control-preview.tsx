"use client";

import { GitBranch, Kanban, ListBullets, TreeStructure } from "@phosphor-icons/react";
import { useState } from "react";
import {
  SegmentedControlSelection,
  SegmentedControlSize,
} from "@/lib/enums/segmented-control";
import type { SegmentedControlOption } from "@/lib/types/segmented-control";
import { SegmentedControl } from "@/shared-components/segmented-control";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** The cohort segments the kit's counted demo switches between. */
enum KitCohortSegment {
  Collected = "collected",
  InProgress = "in_progress",
  DidNotFinish = "did_not_finish",
}

/** The two views the kit's icon demo switches between. */
enum KitView {
  List = "list",
  Board = "board",
}

/** The panes the kit's multiple-choice demo toggles. */
enum KitPane {
  Worktrees = "worktrees",
  Diff = "diff",
}

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const KIT_COHORT_OPTIONS: readonly SegmentedControlOption<KitCohortSegment>[] = [
  { value: KitCohortSegment.Collected, label: "Collected", count: 12 },
  { value: KitCohortSegment.InProgress, label: "In progress", count: 3 },
  { value: KitCohortSegment.DidNotFinish, label: "Didn't finish", count: 0 },
];

const KIT_VIEW_OPTIONS: readonly SegmentedControlOption<KitView>[] = [
  { value: KitView.List, label: "List", icon: ListBullets },
  { value: KitView.Board, label: "Board", icon: Kanban },
];

const KIT_PANE_OPTIONS: readonly SegmentedControlOption<KitPane>[] = [
  { value: KitPane.Worktrees, label: "Worktrees", icon: TreeStructure },
  { value: KitPane.Diff, label: "Diff", icon: GitBranch },
];

const KIT_SIZES: readonly SegmentedControlSize[] = Object.values(SegmentedControlSize);

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** SegmentedControl at every size with counts, then icons, multiple choice, disabled and full width. */
export function KitSegmentedControlSection() {
  const [segment, setSegment] = useState(KitCohortSegment.Collected);
  const [view, setView] = useState(KitView.List);
  const [panes, setPanes] = useState<KitPane[]>([KitPane.Worktrees]);

  return (
    <div className="flex flex-col gap-4">
      {KIT_SIZES.map((size) => (
        <SegmentedControl
          key={size}
          selection={SegmentedControlSelection.Single}
          size={size}
          ariaLabel={`Cohort segment, ${size}`}
          value={segment}
          onValueChange={setSegment}
          options={KIT_COHORT_OPTIONS}
        />
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl
          selection={SegmentedControlSelection.Single}
          ariaLabel="View"
          value={view}
          onValueChange={setView}
          options={KIT_VIEW_OPTIONS}
        />
        <SegmentedControl
          selection={SegmentedControlSelection.Multiple}
          size={SegmentedControlSize.Sm}
          ariaLabel="Panes"
          value={panes}
          onValueChange={setPanes}
          options={KIT_PANE_OPTIONS}
        />
        <SegmentedControl
          selection={SegmentedControlSelection.Single}
          ariaLabel="View, disabled"
          value={view}
          onValueChange={setView}
          isDisabled
          options={KIT_VIEW_OPTIONS}
        />
      </div>
      <div className="max-w-sm">
        <SegmentedControl
          selection={SegmentedControlSelection.Single}
          size={SegmentedControlSize.Lg}
          isFullWidth
          ariaLabel="View, full width"
          value={view}
          onValueChange={setView}
          options={KIT_VIEW_OPTIONS}
        />
      </div>
    </div>
  );
}
