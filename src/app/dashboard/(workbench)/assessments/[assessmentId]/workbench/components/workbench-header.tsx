"use client";

import {
  ArrowSquareOut,
  GitBranch,
  TreeStructure,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { AssessmentRepositoryStatus } from "@/lib/enums/assessments";
import { AppRoute } from "@/lib/enums/routes";
import { StatusTone } from "@/lib/enums/status";
import { WorkbenchPane, WorkbenchSandboxStatus } from "@/lib/enums/workbench";
import { cn } from "@/lib/helpers/common/cn";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";
import type {
  WorkbenchPaneLayout,
  WorkbenchView,
} from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import { Separator } from "@/shadcn-components/separator";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/shadcn-components/toggle-group";
import { BrandMark } from "@/shared-components/brand-mark";
import { BreadcrumbTrail } from "@/shared-components/breadcrumb-trail";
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
  icon: ReactNode;
};

type ConnectionPillProps = {
  sandboxStatus: WorkbenchSandboxStatus | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SANDBOX_STATUS_LABELS: Record<WorkbenchSandboxStatus, string> = {
  [WorkbenchSandboxStatus.Creating]: "Starting",
  [WorkbenchSandboxStatus.Running]: "Ready",
  [WorkbenchSandboxStatus.Paused]: "Paused",
  [WorkbenchSandboxStatus.Terminated]: "Closed",
  [WorkbenchSandboxStatus.Failed]: "Failed",
};

const SANDBOX_STATUS_TONES: Record<WorkbenchSandboxStatus, StatusTone> = {
  [WorkbenchSandboxStatus.Creating]: StatusTone.Gray,
  [WorkbenchSandboxStatus.Running]: StatusTone.Green,
  [WorkbenchSandboxStatus.Paused]: StatusTone.Gray,
  [WorkbenchSandboxStatus.Terminated]: StatusTone.Gray,
  [WorkbenchSandboxStatus.Failed]: StatusTone.Red,
};

const STATUS_DOT_CLASSES: Record<StatusTone, string> = {
  [StatusTone.Green]: "bg-status-green",
  [StatusTone.Amber]: "bg-muted-foreground",
  [StatusTone.Purple]: "bg-muted-foreground",
  [StatusTone.Red]: "bg-status-red",
  [StatusTone.Gray]: "bg-muted-foreground",
};

const PANE_TOGGLES: readonly PaneToggleOption[] = [
  {
    pane: WorkbenchPane.WorktreeRail,
    label: "Worktrees",
    layoutKey: "isWorktreeRailOpen",
    icon: <TreeStructure aria-hidden className="size-3.5" />,
  },
  {
    pane: WorkbenchPane.DiffPanel,
    label: "Diff",
    layoutKey: "isDiffPanelOpen",
    icon: <GitBranch aria-hidden className="size-3.5" />,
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
    <ToggleGroup
      type="multiple"
      variant="outline"
      size="sm"
      aria-label="Panes"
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
    >
      {PANE_TOGGLES.map((toggle) => (
        <ToggleGroupItem
          key={toggle.pane}
          value={toggle.pane}
          className="h-7 cursor-pointer gap-1.5 px-2 text-xs"
        >
          {toggle.icon}
          {toggle.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

// Null while the shell is still asking, which reads as connecting rather than as
// a sandbox in some unknown state.
function ConnectionPill({ sandboxStatus }: ConnectionPillProps) {
  const label =
    sandboxStatus === null
      ? "Connecting"
      : SANDBOX_STATUS_LABELS[sandboxStatus];
  const tone =
    sandboxStatus === null ? StatusTone.Gray : SANDBOX_STATUS_TONES[sandboxStatus];
  const isStarting =
    sandboxStatus === null || sandboxStatus === WorkbenchSandboxStatus.Creating;

  return (
    <span className="text-muted-foreground flex shrink-0 items-center gap-1.5 font-mono text-xs whitespace-nowrap">
      <span
        aria-hidden
        className={cn(
          "size-1.5 rounded-full",
          STATUS_DOT_CLASSES[tone],
          isStarting && "motion-safe:animate-pulse",
        )}
      />
      {label}
    </span>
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
