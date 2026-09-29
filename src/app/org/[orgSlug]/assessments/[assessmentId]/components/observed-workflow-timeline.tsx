import type { Icon } from "@phosphor-icons/react";
import {
  AppWindow,
  BookOpen,
  CaretRight,
  Code,
  Globe,
  Robot,
  TerminalWindow,
  WarningCircle,
} from "@phosphor-icons/react/ssr";
import { RecordingMomentJumpButton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/recording-moment-jump-button";
import { RECORDING_GAP_REASON_LABELS } from "@/lib/constants/assessment-recordings";
import { OBSERVED_ACTIVITY_LABELS } from "@/lib/constants/recording-observations";
import { ObservedApp } from "@/lib/enums/recording-observations";
import { formatRecordingOffset } from "@/lib/helpers/assessment-recordings/format-recording-offset";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import type { ObservedWorkflowRunDetail } from "@/lib/types/assessment-evals";
import type { StampedRecordingGap } from "@/lib/types/assessment-recordings";
import type {
  StoredObservationStep,
  StoredTimeline,
} from "@/lib/types/recording-observations";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";
import { ListBox, ListBoxRows } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** What one timeline row stands for: a phase of work, or a stretch the recording missed. */
enum TimelineRowKind {
  Phase = "phase",
  Gap = "gap",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ObservedWorkflowTimelineProps = {
  recording: ObservedWorkflowRunDetail;
};

type TimelinePhase = StoredTimeline["phases"][number];

type TimelineRow =
  | { kind: TimelineRowKind.Phase; atMs: number; phase: TimelinePhase; steps: StoredObservationStep[] }
  | { kind: TimelineRowKind.Gap; atMs: number; gap: StampedRecordingGap };

type RecordingSpanProps = {
  startedAt: string;
  endedAt: string;
  clockStartedAt: Date;
};

type PhaseRowProps = {
  phase: TimelinePhase;
  steps: StoredObservationStep[];
  recording: ObservedWorkflowRunDetail;
};

type GapRowProps = {
  gap: StampedRecordingGap;
  clockStartedAt: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const OBSERVED_APP_ICONS: Record<ObservedApp, Icon> = {
  [ObservedApp.Editor]: Code,
  [ObservedApp.Terminal]: TerminalWindow,
  [ObservedApp.Browser]: Globe,
  [ObservedApp.AgentUi]: Robot,
  [ObservedApp.Docs]: BookOpen,
  [ObservedApp.Other]: AppWindow,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A phase names its steps by key; one the rollup cited that no longer exists is skipped.
/** The phases and the gaps between them as one list, in recording order. */
function listTimelineRows({ timeline, observations, gaps }: ObservedWorkflowRunDetail): TimelineRow[] {
  const stepsByKey = new Map(
    observations.flatMap((observation) => observation.steps.map((step) => [step.key, step] as const)),
  );
  const phaseRows = (timeline?.phases ?? []).map(
    (phase): TimelineRow => ({
      kind: TimelineRowKind.Phase,
      atMs: Date.parse(phase.startedAt),
      phase,
      steps: phase.observationKeys.flatMap((key) => {
        const step = stepsByKey.get(key);
        return step === undefined ? [] : [step];
      }),
    }),
  );
  const gapRows = gaps.map(
    (gap): TimelineRow => ({ kind: TimelineRowKind.Gap, atMs: Date.parse(gap.startedAt), gap }),
  );
  return [...phaseRows, ...gapRows].toSorted((left, right) => left.atMs - right.atMs);
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function RecordingSpan({ startedAt, endedAt, clockStartedAt }: RecordingSpanProps) {
  return (
    <span className="text-muted-foreground shrink-0 font-mono text-xs tabular-nums">
      {formatRecordingOffset({ at: new Date(startedAt), clockStartedAt })}–
      {formatRecordingOffset({ at: new Date(endedAt), clockStartedAt })}
    </span>
  );
}

function PhaseRow({ phase, steps, recording }: PhaseRowProps) {
  return (
    <Collapsible className="flex flex-col">
      <CollapsibleTrigger className="group hover:bg-muted/50 flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors">
        <CaretRight
          aria-hidden
          className="text-muted-foreground mt-0.5 size-3.5 shrink-0 transition-transform group-data-[state=open]:rotate-90"
        />
        <RecordingSpan
          startedAt={phase.startedAt}
          endedAt={phase.endedAt}
          clockStartedAt={recording.clockStartedAt}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-medium">{phase.title}</span>
          <span className="text-muted-foreground text-sm text-pretty">{phase.summary}</span>
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ol className="flex flex-col gap-1 pb-3 pl-11 pr-4">
          {steps.map((step) => {
            const AppIcon = OBSERVED_APP_ICONS[step.app];
            return (
              <li key={step.key} className="flex items-center gap-2">
                <AppIcon aria-hidden className="text-muted-foreground size-4 shrink-0" />
                <span className="text-muted-foreground shrink-0 font-mono text-xs tabular-nums">
                  {formatRecordingOffset({
                    at: new Date(step.startedAt),
                    clockStartedAt: recording.clockStartedAt,
                  })}
                </span>
                <span className="min-w-0 flex-1 text-sm text-pretty">
                  <span className="font-medium">{OBSERVED_ACTIVITY_LABELS[step.activity]}</span>
                  <span className="text-muted-foreground"> · {step.description}</span>
                </span>
                <RecordingMomentJumpButton
                  at={new Date(step.startedAt)}
                  isFootageDeleted={recording.footageDeletedAt !== null}
                />
              </li>
            );
          })}
        </ol>
      </CollapsibleContent>
    </Collapsible>
  );
}

function GapRow({ gap, clockStartedAt }: GapRowProps) {
  return (
    <div className="text-muted-foreground flex items-center gap-3 px-4 py-2.5 text-sm">
      <WarningCircle aria-hidden className="size-3.5 shrink-0" />
      <RecordingSpan startedAt={gap.startedAt} endedAt={gap.endedAt} clockStartedAt={clockStartedAt} />
      <span className="tabular-nums">
        {formatDurationMs(Date.parse(gap.endedAt) - Date.parse(gap.startedAt))}
      </span>
      <span className="min-w-0 flex-1 truncate">{RECORDING_GAP_REASON_LABELS[gap.reason]}</span>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Text, not footage, so it stays readable after retention deletes the video;
// only the Jump buttons go dark.
/** The recording's phases of work, each opening onto its steps, with the gaps between them. */
export function ObservedWorkflowTimeline({ recording }: ObservedWorkflowTimelineProps) {
  return (
    <ListBox>
      <ListBoxRows>
        {listTimelineRows(recording).map((row) =>
          row.kind === TimelineRowKind.Phase ? (
            <PhaseRow
              key={`phase-${row.atMs}-${row.phase.title}`}
              phase={row.phase}
              steps={row.steps}
              recording={recording}
            />
          ) : (
            <GapRow
              key={`gap-${row.atMs}`}
              gap={row.gap}
              clockStartedAt={recording.clockStartedAt}
            />
          ),
        )}
      </ListBoxRows>
    </ListBox>
  );
}
