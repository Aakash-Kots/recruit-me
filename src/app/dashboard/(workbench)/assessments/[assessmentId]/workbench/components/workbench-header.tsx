"use client";

import {
  ArrowSquareOut,
  GitBranch,
  type Icon,
  TreeStructure,
} from "@phosphor-icons/react";
import { ConnectionPill } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/connection-pill";
import { AssessmentRepositoryStatus } from "@/lib/enums/assessments";
import { AppRoute } from "@/lib/enums/routes";
import {
  SegmentedControlSelection,
  SegmentedControlSize,
} from "@/lib/enums/segmented-control";
import { WorkbenchPane } from "@/lib/enums/workbench";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";
import type {
  WorkbenchPaneLayout,
  WorkbenchView,
} from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import { Separator } from "@/shadcn-components/separator";
import { BrandMark } from "@/shared-components/brand-mark";
import { BreadcrumbTrail } from "@/shared-components/breadcrumb-trail";
import { SegmentedControl } from "@/shared-components/segmented-control";
import { useWorkbenchStore } from "@/stores/workbench-store";
import { WorkbenchPreviewMenu } from "./workbench-preview-menu";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchHeaderProps = {
  view: WorkbenchView;
};

type PaneToggleOption = {
  pane: WorkbenchPane;
  label: string;
  layoutKey: keyof WorkbenchPaneLayout;
  icon: Icon;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PANE_TOGGLES: readonly PaneToggleOption[] = [
  {
    pane: WorkbenchPane.WorktreeRail,
    label: "Worktrees",
    layoutKey: "isWorktreeRailOpen",
    icon: TreeStructure,
  },
  {
    pane: WorkbenchPane.DiffPanel,
    label: "Diff",
    layoutKey: "isDiffPanelOpen",
    icon: GitBranch,
  },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function PaneToggleGroup() {
  const paneLayout = useWorkbenchStore((state) => state.paneLayout);
  const setPaneOpen = useWorkbenchStore((state) => state.setPaneOpen);
  const openPanes = PANE_TOGGLES.filter((toggle) => paneLayout[toggle.layoutKey]).map(
    (toggle) => toggle.pane,
  );

  return (
    <SegmentedControl
      selection={SegmentedControlSelection.Multiple}
      size={SegmentedControlSize.Sm}
      ariaLabel="Panes"
      value={openPanes}
      onValueChange={(values) => {
        const changedToggle = PANE_TOGGLES.find(
          (toggle) => values.includes(toggle.pane) !== paneLayout[toggle.layoutKey],
        );
        if (changedToggle === undefined) return;
        setPaneOpen({
          pane: changedToggle.pane,
          isOpen: !paneLayout[changedToggle.layoutKey],
        });
      }}
      options={PANE_TOGGLES.map((toggle) => ({
        value: toggle.pane,
        label: toggle.label,
        icon: toggle.icon,
      }))}
    />
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Deliberately one line tall: every pixel here is a pixel the candidate does not
// get for the diff they are reading.
/** The workbench's chrome: where they are, how to leave, and what is open. */
export function WorkbenchHeader({ view }: WorkbenchHeaderProps) {
  const connection = useWorkbenchStore((state) => state.connection);
  const repository = view.repository;
  const trail: BreadcrumbItem[] = [
    { label: "Assessments", href: AppRoute.Assessments },
    {
      label: view.briefTitle,
      href: `${AppRoute.Assessments}/${view.assessmentId}`,
    },
    { label: "Workbench", href: null },
  ];

  return (
    <header className="border-border bg-background flex h-10 shrink-0 items-center gap-3 border-b px-3">
      <div className="flex min-w-0 items-center gap-1.5">
        <BrandMark hasWordmark={false} />
        <Separator
          orientation="vertical"
          className="mr-1 data-[orientation=vertical]:h-4"
        />
        <BreadcrumbTrail items={trail} />
      </div>

      <div className="flex flex-1 items-center justify-center gap-1">
        <PaneToggleGroup />
        <WorkbenchPreviewMenu />
      </div>

      {repository !== null &&
      repository.status === AssessmentRepositoryStatus.Provisioned ? (
        <span className="text-muted-foreground hidden text-xs text-pretty lg:inline">
          Accept the invitation on GitHub to start working.
        </span>
      ) : null}

      <ConnectionPill sandboxStatus={connection.sandboxStatus} />

      {repository === null ? null : (
        <Button
          asChild
          size="sm"
          variant="outline"
          className="h-7 shrink-0 cursor-pointer gap-1.5 px-2 text-xs"
        >
          <a
            href={`${repository.htmlUrl}/compare`}
            target="_blank"
            rel="noreferrer"
          >
            Create pull request
            <ArrowSquareOut aria-hidden className="size-3.5" />
          </a>
        </Button>
      )}
    </header>
  );
}
