"use client";

import { Check, TerminalWindow, Timer } from "@phosphor-icons/react";
import { ConnectionPill } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/components/connection-pill";
import { useServerNow } from "@/hooks/use-server-now";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { AssessmentCountdownStage } from "@/lib/enums/assessments";
import { AppRoute } from "@/lib/enums/routes";
import { WorkbenchPane } from "@/lib/enums/workbench";
import { resolveCountdownStage } from "@/lib/helpers/assessments/resolve-countdown-stage";
import { cn } from "@/lib/helpers/common/cn";
import { formatCountdown } from "@/lib/helpers/common/format-countdown";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { buildCandidateAssessmentRoute } from "@/lib/helpers/routes/build-candidate-assessment-route";
import type { FollowUpWorkbenchView } from "@/lib/types/assessment-follow-ups";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";
import { Button } from "@/shadcn-components/button";
import { Separator } from "@/shadcn-components/separator";
import { BrandMark } from "@/shared-components/brand-mark";
import { BreadcrumbTrail } from "@/shared-components/breadcrumb-trail";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpHeaderProps = {
  view: FollowUpWorkbenchView;
  /** When the live take began; null while nothing records. */
  recordingStartedAt: Date | null;
  canFinish: boolean;
  onFinish: () => void;
};

type DeadlineChipProps = {
  view: FollowUpWorkbenchView;
  /** The server's current instant; null until mounted. */
  now: Date | null;
};

type RecordingChipProps = {
  startedAt: Date;
  now: Date | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const HEADER_TICK_MS = 1_000;

const STAGE_TEXT_CLASSES: Record<AssessmentCountdownStage, string> = {
  [AssessmentCountdownStage.Running]: "text-muted-foreground",
  [AssessmentCountdownStage.Warning]: "text-status-amber",
  [AssessmentCountdownStage.Urgent]: "text-status-red",
  [AssessmentCountdownStage.TimeUp]: "text-status-red",
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Before the take starts only the start deadline matters; once it runs, the
// clock counts down to when the server closes it.
function DeadlineChip({ view, now }: DeadlineChipProps) {
  const { followUp, displayTimeZone } = view;

  if (followUp.status !== AssessmentFollowUpStatus.InProgress) {
    return (
      <span className="text-muted-foreground hidden text-xs lg:inline">
        Start by {formatDateTime({ value: followUp.dueAt, timeZone: displayTimeZone })}
      </span>
    );
  }

  const stage =
    now === null
      ? AssessmentCountdownStage.Running
      : resolveCountdownStage({ dueAt: followUp.expiresAt, now });

  return (
    <span
      className={cn("flex items-center gap-1.5 text-xs", STAGE_TEXT_CLASSES[stage])}
      title={`Closes ${formatDateTime({ value: followUp.expiresAt, timeZone: displayTimeZone })}`}
    >
      <Timer aria-hidden className="size-3.5" />
      <span className="font-mono tabular-nums">
        {now === null
          ? "--:--"
          : formatCountdown((followUp.expiresAt.getTime() - now.getTime()) / 1000)}
      </span>
      <span className="sr-only">left</span>
    </span>
  );
}

function RecordingChip({ startedAt, now }: RecordingChipProps) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        aria-hidden
        className="bg-destructive size-2 shrink-0 rounded-full motion-safe:animate-pulse"
      />
      <span className="text-destructive text-xs font-semibold">REC</span>
      <span className="text-muted-foreground font-mono text-xs tabular-nums">
        {now === null
          ? "--:--"
          : formatCountdown((now.getTime() - startedAt.getTime()) / 1000)}
      </span>
    </span>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The follow-up's one-line chrome: where they are, the clock, the recording, and Finish. */
export function FollowUpHeader({
  view,
  recordingStartedAt,
  canFinish,
  onFinish,
}: FollowUpHeaderProps) {
  const now = useServerNow({ serverNow: view.serverNow, tickMs: HEADER_TICK_MS });
  const sandboxStatus = useWorkbenchStore((state) => state.connection.sandboxStatus);
  const isTerminalOpen = useWorkbenchStore((state) => state.paneLayout.isTerminalOpen);
  const setPaneOpen = useWorkbenchStore((state) => state.setPaneOpen);

  const trail: BreadcrumbItem[] = [
    { label: "Assessments", href: AppRoute.Assessments },
    {
      label: view.briefTitle,
      href: buildCandidateAssessmentRoute({ assessmentId: view.assessmentId }),
    },
    { label: "Follow-up", href: null },
  ];

  return (
    <header className="border-border bg-background flex h-10 shrink-0 items-center gap-3 border-b px-3">
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <BrandMark hasWordmark={false} />
        <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
        <BreadcrumbTrail items={trail} />
      </div>

      <Button
        type="button"
        size="sm"
        variant="ghost"
        aria-pressed={isTerminalOpen}
        title="Toggle terminal (Ctrl+`)"
        className={cn(
          "h-7 shrink-0 cursor-pointer gap-1.5 px-2 text-xs",
          isTerminalOpen && "bg-muted",
        )}
        onClick={() => setPaneOpen({ pane: WorkbenchPane.Terminal, isOpen: !isTerminalOpen })}
      >
        <TerminalWindow aria-hidden className="size-3.5" />
        Terminal
      </Button>

      <DeadlineChip view={view} now={now} />

      {recordingStartedAt === null ? null : (
        <RecordingChip startedAt={recordingStartedAt} now={now} />
      )}

      <ConnectionPill sandboxStatus={sandboxStatus} />

      <PrimaryCtaButton
        type="button"
        size="sm"
        className="h-7 shrink-0 cursor-pointer gap-1.5 px-3 text-xs"
        disabled={!canFinish}
        onClick={onFinish}
      >
        <Check aria-hidden className="size-3.5" />
        Finish
      </PrimaryCtaButton>
    </header>
  );
}
