import type { Icon } from "@phosphor-icons/react";
import {
  ChatCircleText,
  Eye,
  FloppyDisk,
  GitDiff,
  HandPalm,
  HandPointing,
  MagnifyingGlass,
  MapTrifold,
  PencilSimpleLine,
  Robot,
  SteeringWheel,
  TerminalWindow,
  Timer,
  UsersThree,
  WarningCircle,
  Wrench,
} from "@phosphor-icons/react/ssr";
import { AssessmentAnswerCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-answer-card";
import { AssessmentDetailBlock } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-block";
import { InfoTooltip } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/info-tooltip";
import { STATUS_TONE_TEXT_CLASSES } from "@/lib/constants/status";
import {
  WORKING_HABIT_DESCRIPTIONS,
  WORKING_HABIT_LABELS,
} from "@/lib/constants/workbench";
import {
  AssessmentAnswerCardVariant,
  AssessmentDetailSection,
} from "@/lib/enums/assessments";
import { GlassmorphicCardVariant } from "@/lib/enums/glassmorphic-card";
import { CaptureMetricName } from "@/lib/enums/capture";
import { WorkingWithAiKind } from "@/lib/enums/capture-query";
import { StatusTone } from "@/lib/enums/status";
import { WorkingHabitKind, WorkingHabitStatKind } from "@/lib/enums/workbench";
import { cn } from "@/lib/helpers/common/cn";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildWorkingHabits } from "@/lib/helpers/workbench/build-working-habits";
import { describeWorkingStyle } from "@/lib/helpers/workbench/describe-working-style";
import type {
  AvailableWorkingWithAi,
  WorkingWithAi,
  WorkingWithAiCoverage,
} from "@/lib/types/capture-query";
import type { WorkingHabit, WorkingHabitStat } from "@/lib/types/workbench";
import {
  GlassmorphicCard,
  GlassmorphicCardGrid,
} from "@/shared-components/glassmorphic-card";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentWorkingWithAiCardProps = {
  /** Null under a disclosure that captures nothing, or a record with no agent activity. */
  workingWithAi: WorkingWithAi | null;
  /** True while the assessment is still with the candidate. */
  isStillWorking: boolean;
  now: Date;
};

type AssessmentWorkingWithAiDetailProps = {
  workingWithAi: AvailableWorkingWithAi;
};

type HabitChipProps = {
  habit: WorkingHabit;
};

type CaptureFootnoteProps = {
  coverage: WorkingWithAiCoverage;
};

type CaptureFactsProps = {
  coverage: WorkingWithAiCoverage;
};

type HabitCardProps = {
  habit: WorkingHabit;
};

type HabitStatRowProps = {
  stat: WorkingHabitStat;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const HABIT_ICONS: Record<WorkingHabitKind, Icon> = {
  [WorkingHabitKind.Steering]: SteeringWheel,
  [WorkingHabitKind.Checking]: MagnifyingGlass,
  [WorkingHabitKind.HandsOn]: HandPointing,
  [WorkingHabitKind.Delegating]: Robot,
};

const HABIT_STAT_ICONS: Record<WorkingHabitStatKind, Icon> = {
  [WorkingHabitStatKind.Prompts]: ChatCircleText,
  [WorkingHabitStatKind.PlanModePrompts]: MapTrifold,
  [WorkingHabitStatKind.MedianPromptGap]: Timer,
  [WorkingHabitStatKind.Interrupts]: HandPalm,
  [WorkingHabitStatKind.DiffReviewRate]: GitDiff,
  [WorkingHabitStatKind.DiffReviewTime]: Eye,
  [WorkingHabitStatKind.TerminalCommands]: TerminalWindow,
  [WorkingHabitStatKind.HandEditedLines]: PencilSimpleLine,
  [WorkingHabitStatKind.ManualSaves]: FloppyDisk,
  [WorkingHabitStatKind.ToolCalls]: Wrench,
  [WorkingHabitStatKind.Subagents]: UsersThree,
  [WorkingHabitStatKind.FailedTurns]: WarningCircle,
};

const SHORT_SHA_LENGTH = 7;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// A failed turn is the one count that is itself a warning, so it alone takes a tone.
function HabitStatRow({ stat }: HabitStatRowProps) {
  const StatIcon = HABIT_STAT_ICONS[stat.kind];
  const isWarning =
    stat.kind === WorkingHabitStatKind.FailedTurns && !stat.isZero;

  return (
    <li
      className={cn(
        "flex items-center gap-2",
        stat.isZero && "text-muted-foreground",
      )}
    >
      <StatIcon
        aria-hidden
        className={cn(
          "size-4 shrink-0",
          isWarning
            ? STATUS_TONE_TEXT_CLASSES[StatusTone.Red]
            : "text-muted-foreground",
        )}
      />
      <span
        className={cn(
          "text-sm font-semibold tabular-nums",
          stat.isZero && "font-normal",
          isWarning && STATUS_TONE_TEXT_CLASSES[StatusTone.Red],
        )}
      >
        {stat.value}
      </span>
      <span className="text-muted-foreground truncate text-xs">
        {stat.label}
      </span>
    </li>
  );
}

function HabitCard({ habit }: HabitCardProps) {
  const HabitIcon = HABIT_ICONS[habit.kind];
  const label = WORKING_HABIT_LABELS[habit.kind];

  return (
    <GlassmorphicCard variant={GlassmorphicCardVariant.Custom}>
      <div className="flex h-full flex-col gap-3">
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className="bg-muted flex size-7 shrink-0 items-center justify-center rounded-md"
          >
            <HabitIcon className="size-4" />
          </span>
          <h3 className="text-sm font-medium">{label}</h3>
          <span className="ml-auto flex">
            <InfoTooltip subject={label}>
              {WORKING_HABIT_DESCRIPTIONS[habit.kind]}
            </InfoTooltip>
          </span>
        </div>
        <p className="text-sm text-pretty">{habit.summary}</p>
        <ul className="mt-auto flex flex-col gap-1.5">
          {habit.stats.map((stat) => (
            <HabitStatRow key={stat.kind} stat={stat} />
          ))}
        </ul>
      </div>
    </GlassmorphicCard>
  );
}

// The habit's one-line reading hides behind the chip, so the card stays one
// glance while the sentence is a hover away.
function HabitChip({ habit }: HabitChipProps) {
  const HabitIcon = HABIT_ICONS[habit.kind];

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="bg-muted hover:bg-accent focus-visible:ring-ring inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          <HabitIcon aria-hidden className="size-3.5 shrink-0" />
          {WORKING_HABIT_LABELS[habit.kind]}
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">{habit.summary}</TooltipContent>
    </Tooltip>
  );
}

// A changed capture setup limits what the signals can speak to, so the footnote
// flags it rather than leaving it to the sheet.
function CaptureFootnote({ coverage }: CaptureFootnoteProps) {
  const hasCaptureChanged =
    coverage.captureConfigChange !== null ||
    coverage.midSessionSettingsChange !== null;
  if (!hasCaptureChanged) return null;

  return (
    <span className={STATUS_TONE_TEXT_CLASSES[StatusTone.Amber]}>
      Capture changed
    </span>
  );
}

// Nothing to list means the capture saw everything it was set up to see.
function CaptureFacts({ coverage }: CaptureFactsProps) {
  if (
    coverage.captureConfigChange === null &&
    coverage.midSessionSettingsChange === null &&
    !coverage.snapshotsUnavailable
  ) {
    return (
      <p className="text-muted-foreground text-sm">
        Captured as set up, with no changes mid-attempt.
      </p>
    );
  }

  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 text-sm">
      {coverage.captureConfigChange === null ? null : (
        <>
          <dt className="text-muted-foreground">Config changed</dt>
          <dd>
            <code className="font-mono text-xs">
              {coverage.captureConfigChange.sha.slice(0, SHORT_SHA_LENGTH)}
            </code>
          </dd>
        </>
      )}
      {coverage.midSessionSettingsChange === null ? null : (
        <>
          <dt className="text-muted-foreground">Settings changed</dt>
          <dd>mid-session</dd>
        </>
      )}
      {coverage.snapshotsUnavailable ? (
        <>
          <dt className="text-muted-foreground">Working-tree snapshots</dt>
          <dd>unavailable</dd>
        </>
      ) : null}
    </dl>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Live, the card says only how far along the candidate is: habits are read off
// the frozen record, so nothing is ranked against a tally still moving.
/** The overview card for working with AI: the style in a sentence, four habit chips, and any capture change. */
export function AssessmentWorkingWithAiCard({
  workingWithAi,
  isStillWorking,
  now,
}: AssessmentWorkingWithAiCardProps) {
  if (workingWithAi?.kind === WorkingWithAiKind.InProgress) {
    const lastActivity =
      workingWithAi.lastEventAt === null
        ? ""
        : ` · last activity ${formatTimeDistance({ from: workingWithAi.lastEventAt, to: now })} ago`;
    return (
      <AssessmentAnswerCard
        variant={AssessmentAnswerCardVariant.Pending}
        section={AssessmentDetailSection.WorkingWithAi}
        pill={{ tone: StatusTone.Gray, label: "Live" }}
        note={`${pluralize(workingWithAi.promptCount, "prompt")} so far${lastActivity}`}
      />
    );
  }

  if (workingWithAi?.kind === WorkingWithAiKind.Processing) {
    return (
      <AssessmentAnswerCard
        variant={AssessmentAnswerCardVariant.Pending}
        section={AssessmentDetailSection.WorkingWithAi}
        pill={{ tone: StatusTone.Gray, label: "Processing" }}
        note="Summarising the session…"
      />
    );
  }

  if (workingWithAi?.kind !== WorkingWithAiKind.Available) {
    return (
      <AssessmentAnswerCard
        variant={AssessmentAnswerCardVariant.Pending}
        section={AssessmentDetailSection.WorkingWithAi}
        pill={{
          tone: StatusTone.Gray,
          label: isStillWorking ? "Waiting" : "Not captured",
        }}
        note={
          isStillWorking
            ? "Prompts and habits appear here once they start working with the agent."
            : "No agent activity was captured."
        }
      />
    );
  }

  return (
    <AssessmentAnswerCard
      variant={AssessmentAnswerCardVariant.Content}
      section={AssessmentDetailSection.WorkingWithAi}
      answer={describeWorkingStyle(workingWithAi.metrics)}
      pill={{
        tone: StatusTone.Gray,
        label: pluralize(
          workingWithAi.metrics[CaptureMetricName.PromptCount] ?? 0,
          "prompt",
        ),
      }}
      footnote={<CaptureFootnote coverage={workingWithAi.coverage} />}
    >
      <div className="flex flex-wrap gap-1.5">
        {buildWorkingHabits(workingWithAi.metrics).map((habit) => (
          <HabitChip key={habit.kind} habit={habit} />
        ))}
      </div>
    </AssessmentAnswerCard>
  );
}

/** The working-with-AI sheet: each habit with its counts, and capture. */
export function AssessmentWorkingWithAiDetail({
  workingWithAi,
}: AssessmentWorkingWithAiDetailProps) {
  return (
    <>
      <AssessmentDetailBlock title="Habits">
        <GlassmorphicCardGrid columns={2}>
          {buildWorkingHabits(workingWithAi.metrics).map((habit) => (
            <HabitCard key={habit.kind} habit={habit} />
          ))}
        </GlassmorphicCardGrid>
      </AssessmentDetailBlock>
      <AssessmentDetailBlock title="Capture">
        <CaptureFacts coverage={workingWithAi.coverage} />
      </AssessmentDetailBlock>
    </>
  );
}
