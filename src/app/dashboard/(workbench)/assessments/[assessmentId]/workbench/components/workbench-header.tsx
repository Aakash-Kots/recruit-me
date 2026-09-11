"use client";

import {
  ArrowLeft,
  ArrowSquareOut,
  GitBranch,
  Terminal,
  TreeStructure,
} from "@phosphor-icons/react";
import Link from "next/link";
import { AssessmentRepositoryStatus } from "@/lib/enums/assessments";
import { AppRoute } from "@/lib/enums/routes";
import { WorkbenchPane, WorkbenchSandboxStatus } from "@/lib/enums/workbench";
import type { WorkbenchView } from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchHeaderProps = {
  view: WorkbenchView;
};

type PaneToggleProps = {
  pane: WorkbenchPane;
  label: string;
  isOpen: boolean;
  icon: React.ReactNode;
  /** Announces output the candidate has not looked at; only the terminal sets it. */
  hasUnseenOutput: boolean;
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

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function PaneToggle({
  pane,
  label,
  isOpen,
  icon,
  hasUnseenOutput,
}: PaneToggleProps) {
  const setPaneOpen = useWorkbenchStore((state) => state.setPaneOpen);

  return (
    <Button
      type="button"
      size="sm"
      variant={isOpen ? "secondary" : "ghost"}
      aria-pressed={isOpen}
      className="h-7 cursor-pointer gap-1.5 px-2 text-xs"
      onClick={() => setPaneOpen({ pane, isOpen: !isOpen })}
    >
      {icon}
      {label}
      {hasUnseenOutput ? (
        <span aria-hidden className="bg-primary size-1.5 rounded-full" />
      ) : null}
    </Button>
  );
}

// Null while the shell is still asking, which reads as connecting rather than as
// a sandbox in some unknown state.
function ConnectionPill({ sandboxStatus }: ConnectionPillProps) {
  const isReady = sandboxStatus === WorkbenchSandboxStatus.Running;
  const label =
    sandboxStatus === null
      ? "Connecting"
      : SANDBOX_STATUS_LABELS[sandboxStatus];

  return (
    <span className="text-muted-foreground flex items-center gap-1.5 font-mono text-xs">
      <span
        aria-hidden
        className={`size-1.5 rounded-full ${isReady ? "bg-primary" : "bg-muted-foreground"}`}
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
  const paneLayout = useWorkbenchStore((state) => state.paneLayout);
  const activeWorktreeId = useWorkbenchStore(
    (state) => state.worktrees.activeWorktreeId,
  );
  const hasUnseenTerminalOutput = useWorkbenchStore((state) =>
    activeWorktreeId === null
      ? false
      : (state.terminal.ptys[activeWorktreeId]?.hasUnseenOutput ?? false),
  );
  const repository = view.repository;

  return (
    <header className="border-border/60 flex h-10 shrink-0 items-center gap-3 border-b px-3">
      <Button
        asChild
        size="sm"
        variant="ghost"
        className="h-7 cursor-pointer gap-1.5 px-2 text-xs"
      >
        <Link href={`${AppRoute.Assessments}/${view.assessmentId}`}>
          <ArrowLeft aria-hidden className="size-3.5" />
          Assessment
        </Link>
      </Button>

      <span className="truncate text-sm font-medium">{view.briefTitle}</span>

      <div className="flex flex-1 items-center justify-center gap-1">
        <PaneToggle
          pane={WorkbenchPane.WorktreeRail}
          label="Worktrees"
          isOpen={paneLayout.isWorktreeRailOpen}
          icon={<TreeStructure aria-hidden className="size-3.5" />}
          hasUnseenOutput={false}
        />
        <PaneToggle
          pane={WorkbenchPane.Terminal}
          label="Terminal"
          isOpen={paneLayout.isTerminalOpen}
          icon={<Terminal aria-hidden className="size-3.5" />}
          hasUnseenOutput={
            !paneLayout.isTerminalOpen && hasUnseenTerminalOutput
          }
        />
        <PaneToggle
          pane={WorkbenchPane.DiffPanel}
          label="Diff"
          isOpen={paneLayout.isDiffPanelOpen}
          icon={<GitBranch aria-hidden className="size-3.5" />}
          hasUnseenOutput={false}
        />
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
          className="h-7 cursor-pointer gap-1.5 px-2 text-xs"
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
