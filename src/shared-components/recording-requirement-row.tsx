import {
  CheckCircle,
  CircleNotch,
  type Icon,
  Warning,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { RecordingRequirementState } from "@/lib/enums/assessment-recordings";
import { cn } from "@/lib/helpers/common/cn";
import { AnimatedCollapse } from "@/shared-components/animated-collapse";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordingRequirementRowProps = {
  icon: Icon;
  label: string;
  state: RecordingRequirementState;
  detail: string;
  /** Shown beside the label, such as the mic's level; null for none. */
  meter: ReactNode;
  /** Replaces the state badge, such as a button to allow it; null for none. */
  action: ReactNode;
  isCollapsed: boolean;
};

type RequirementStateBadgeProps = {
  state: RecordingRequirementState;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const REQUIREMENT_STATE_LABELS: Record<RecordingRequirementState, string> = {
  [RecordingRequirementState.Waiting]: "Not shared",
  [RecordingRequirementState.Requesting]: "Waiting",
  [RecordingRequirementState.Ready]: "Ready",
  [RecordingRequirementState.Blocked]: "Blocked",
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function RequirementStateBadge({ state }: RequirementStateBadgeProps) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-1.5 text-xs font-medium",
        state === RecordingRequirementState.Ready && "text-primary",
        state === RecordingRequirementState.Blocked && "text-destructive",
        (state === RecordingRequirementState.Waiting ||
          state === RecordingRequirementState.Requesting) &&
          "text-muted-foreground",
      )}
    >
      {state === RecordingRequirementState.Ready ? (
        <CheckCircle weight="fill" className="size-4" />
      ) : state === RecordingRequirementState.Blocked ? (
        <Warning weight="fill" className="size-4" />
      ) : state === RecordingRequirementState.Requesting ? (
        <CircleNotch className="size-4 motion-safe:animate-spin" />
      ) : null}
      {REQUIREMENT_STATE_LABELS[state]}
    </span>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One thing a recording needs before it can start, such as the screen or the mic, and its state. */
export function RecordingRequirementRow({
  icon: RowIcon,
  label,
  state,
  detail,
  meter,
  action,
  isCollapsed,
}: RecordingRequirementRowProps) {
  return (
    <li
      className={cn(
        "flex items-center gap-3 transition-[padding] duration-300 ease-out motion-reduce:transition-none",
        isCollapsed ? "py-3" : "py-4",
      )}
    >
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-full",
          state === RecordingRequirementState.Ready
            ? "bg-primary/10 text-primary"
            : "bg-muted text-muted-foreground",
        )}
      >
        <RowIcon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium">{label}</span>
          {meter}
        </div>
        <AnimatedCollapse isCollapsed={isCollapsed}>
          <p className="text-muted-foreground pt-1 text-sm text-pretty">{detail}</p>
        </AnimatedCollapse>
      </div>
      {action ?? <RequirementStateBadge state={state} />}
    </li>
  );
}
