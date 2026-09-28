"use client";

import { StatusTone } from "@/lib/enums/status";
import { WorkbenchSandboxStatus } from "@/lib/enums/workbench";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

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

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Null while the shell is still asking, which reads as connecting rather than as
// a sandbox in some unknown state.
/** The sandbox's state as a dot and a word, for the workbench headers. */
export function ConnectionPill({ sandboxStatus }: ConnectionPillProps) {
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
