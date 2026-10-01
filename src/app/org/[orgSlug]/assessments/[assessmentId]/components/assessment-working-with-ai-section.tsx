import type { Icon } from "@phosphor-icons/react";
import {
  ArrowsClockwise,
  ChatCircleText,
  Eye,
  FloppyDisk,
  GitBranch,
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
import { StatusTone } from "@/lib/enums/status";
import { WorkingHabitKind, WorkingHabitStatKind } from "@/lib/enums/workbench";
import { cn } from "@/lib/helpers/common/cn";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildWorkingHabits } from "@/lib/helpers/workbench/build-working-habits";
import { describeWorkingStyle } from "@/lib/helpers/workbench/describe-working-style";
import type {
  AvailableWorkbenchDisclosure,
  WorkbenchCoverageView,
  WorkingHabit,
  WorkingHabitStat,
} from "@/lib/types/workbench";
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
  /** Null until the agent has done something, which leaves the card pending. */
  workbench: AvailableWorkbenchDisclosure | null;
  /** True while the assessment is still with the candidate. */
  isStillWorking: boolean;
};

type AssessmentWorkingWithAiDetailProps = {
  workbench: AvailableWorkbenchDisclosure;
};

type HabitChipProps = {
  habit: WorkingHabit;
};

type CaptureFootnoteProps = {
  coverage: WorkbenchCoverageView;
};

type CaptureFactsProps = {
  coverage: WorkbenchCoverageView;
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
  [WorkingHabitStatKind.Worktrees]: GitBranch,
  [WorkingHabitStatKind.AgentTurns]: ArrowsClockwise,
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
// flags it beside the share rather than leaving it to the sheet.
function CaptureFootnote({ coverage }: CaptureFootnoteProps) {
  const hasCaptureChanged =
    coverage.captureConfigChange !== null ||
    coverage.midSessionSettingsChange !== null;

  return (
    <>
      {coverage.workbenchCommitShare === null
        ? null
        : `${Math.round(coverage.workbenchCommitShare * 100)}% of commits observed`}
      {hasCaptureChanged ? (
        <span className={STATUS_TONE_TEXT_CLASSES[StatusTone.Amber]}>
          {coverage.workbenchCommitShare === null ? "" : " · "}capture changed
        </span>
      ) : null}
    </>
  );
}

function CaptureFacts({ coverage }: CaptureFactsProps) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 text-sm">
      <dt className="text-muted-foreground">Commits observed</dt>
      <dd className="font-mono tabular-nums">
        {coverage.workbenchCommitShare === null
          ? "—"
          : `${Math.round(coverage.workbenchCommitShare * 100)}%`}
      </dd>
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

/** The overview card for working with AI: the style in a sentence, four habit chips, and the capture share. */
export function AssessmentWorkingWithAiCard({
  workbench,
  isStillWorking,
}: AssessmentWorkingWithAiCardProps) {
  if (workbench === null) {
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
      answer={describeWorkingStyle(workbench.metrics)}
      pill={{
        tone: StatusTone.Gray,
        label: pluralize(workbench.metrics.promptCount, "prompt"),
      }}
      footnote={<CaptureFootnote coverage={workbench.coverage} />}
    >
      <div className="flex flex-wrap gap-1.5">
        {buildWorkingHabits(workbench.metrics).map((habit) => (
          <HabitChip key={habit.kind} habit={habit} />
        ))}
      </div>
    </AssessmentAnswerCard>
  );
}

/** The working-with-AI sheet: each habit with its counts, and capture. */
export function AssessmentWorkingWithAiDetail({
  workbench,
}: AssessmentWorkingWithAiDetailProps) {
  return (
    <>
      <AssessmentDetailBlock title="Habits">
        <GlassmorphicCardGrid columns={2}>
          {buildWorkingHabits(workbench.metrics).map((habit) => (
            <HabitCard key={habit.kind} habit={habit} />
          ))}
        </GlassmorphicCardGrid>
      </AssessmentDetailBlock>
      <AssessmentDetailBlock title="Capture">
        <CaptureFacts coverage={workbench.coverage} />
      </AssessmentDetailBlock>
    </>
  );
}
