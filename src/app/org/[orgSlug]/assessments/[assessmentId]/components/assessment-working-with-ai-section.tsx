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
  HourglassMedium,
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
import { EvidenceLink } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-controls";
import { InfoTooltip } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/info-tooltip";
import { STATUS_TONE_TEXT_CLASSES } from "@/lib/constants/status";
import {
  WORKBENCH_PROMPT_ANCHOR_PREFIX,
  WORKBENCH_PROMPT_SCORE_MAX,
  WORKING_HABIT_DESCRIPTIONS,
  WORKING_HABIT_LABELS,
} from "@/lib/constants/workbench";
import {
  AssessmentAnswerCardVariant,
  AssessmentDetailSection,
  AssessmentEvidenceTab,
} from "@/lib/enums/assessments";
import { GlassmorphicCardVariant } from "@/lib/enums/glassmorphic-card";
import { StatusTone } from "@/lib/enums/status";
import { WorkingHabitKind, WorkingHabitStatKind } from "@/lib/enums/workbench";
import { cn } from "@/lib/helpers/common/cn";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildWorkingHabits } from "@/lib/helpers/workbench/build-working-habits";
import { computePromptDimensionMeans } from "@/lib/helpers/workbench/compute-prompt-dimension-means";
import { describePromptDimensions } from "@/lib/helpers/workbench/describe-prompt-dimensions";
import { describeWorkingStyle } from "@/lib/helpers/workbench/describe-working-style";
import { pickPromptExtremes } from "@/lib/helpers/workbench/pick-prompt-extremes";
import type {
  AvailableWorkbenchDisclosure,
  PromptQualityDimensionMeans,
  WorkbenchCoverageView,
  WorkbenchPromptView,
  WorkingHabit,
  WorkingHabitStat,
} from "@/lib/types/workbench";
import {
  GlassmorphicCard,
  GlassmorphicCardGrid,
} from "@/shared-components/glassmorphic-card";
import { ListBox } from "@/shared-components/list-box";
import { PromptDimensionBars } from "@/shared-components/prompt-dimension-bars";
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
  isStillWorking: boolean;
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

type PromptQualityProps = {
  dimensions: PromptQualityDimensionMeans | null;
  isStillWorking: boolean;
};

type HabitCardProps = {
  habit: WorkingHabit;
};

type HabitStatRowProps = {
  stat: WorkingHabitStat;
};

type PromptExtremeCardProps = {
  label: string;
  prompt: WorkbenchPromptView;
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

// Scoring runs once at submission, so an unscored section says when the bars
// will arrive rather than showing empty ones.
function PromptQuality({ dimensions, isStillWorking }: PromptQualityProps) {
  return (
    <ListBox>
      <div className="flex flex-col gap-3 p-4">
        {dimensions === null ? (
          <p className="text-muted-foreground flex items-center gap-1.5 text-sm">
            <HourglassMedium aria-hidden className="size-4 shrink-0" />
            {isStillWorking
              ? "Prompt quality is scored when they submit."
              : "Prompt scoring has not finished yet."}
          </p>
        ) : (
          <>
            <p className="text-sm text-pretty">
              {describePromptDimensions(dimensions)}
            </p>
            <PromptDimensionBars dimensions={dimensions} />
          </>
        )}
      </div>
    </ListBox>
  );
}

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

function PromptExtremeCard({ label, prompt }: PromptExtremeCardProps) {
  return (
    <ListBox>
      <div className="flex flex-col gap-2 p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-muted-foreground text-xs">{label}</h3>
          <span className="font-mono text-xs tabular-nums">
            {prompt.qualityScore} / {WORKBENCH_PROMPT_SCORE_MAX}
          </span>
        </div>
        <p className="line-clamp-3 text-sm text-pretty">{prompt.text}</p>
        {prompt.qualityRationale === null ? null : (
          <p className="text-muted-foreground text-xs text-pretty">
            {prompt.qualityRationale}
          </p>
        )}
        <span className="text-xs">
          <EvidenceLink
            tab={AssessmentEvidenceTab.Prompts}
            anchor={`${WORKBENCH_PROMPT_ANCHOR_PREFIX}${prompt.sessionEventId}`}
          >
            View in prompts
          </EvidenceLink>
        </span>
      </div>
    </ListBox>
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

  // The mean is the one number that grades the prompts; before scoring runs the
  // count is the honest stand-in.
  const { promptQualityMean, promptCount } = workbench.metrics;

  return (
    <AssessmentAnswerCard
      variant={AssessmentAnswerCardVariant.Content}
      section={AssessmentDetailSection.WorkingWithAi}
      answer={describeWorkingStyle(workbench.metrics)}
      pill={{
        tone: StatusTone.Gray,
        label:
          promptQualityMean === null
            ? pluralize(promptCount, "prompt")
            : `${promptQualityMean.toFixed(1)} / ${WORKBENCH_PROMPT_SCORE_MAX}`,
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

/** The working-with-AI sheet: prompt quality, each habit with its counts, the best and worst prompts, and capture. */
export function AssessmentWorkingWithAiDetail({
  workbench,
  isStillWorking,
}: AssessmentWorkingWithAiDetailProps) {
  const dimensions = computePromptDimensionMeans(workbench.prompts);
  const extremes = pickPromptExtremes(workbench.prompts);

  return (
    <>
      <AssessmentDetailBlock title="Prompt quality">
        <PromptQuality
          dimensions={dimensions}
          isStillWorking={isStillWorking}
        />
      </AssessmentDetailBlock>
      <AssessmentDetailBlock title="Habits">
        <GlassmorphicCardGrid columns={2}>
          {buildWorkingHabits(workbench.metrics).map((habit) => (
            <HabitCard key={habit.kind} habit={habit} />
          ))}
        </GlassmorphicCardGrid>
      </AssessmentDetailBlock>
      {extremes === null ? null : (
        <AssessmentDetailBlock title="Prompts at either end">
          <div className="grid gap-3 sm:grid-cols-2">
            <PromptExtremeCard
              label="Strongest prompt"
              prompt={extremes.strongest}
            />
            <PromptExtremeCard
              label="Weakest prompt"
              prompt={extremes.weakest}
            />
          </div>
        </AssessmentDetailBlock>
      )}
      <AssessmentDetailBlock title="Capture">
        <CaptureFacts coverage={workbench.coverage} />
      </AssessmentDetailBlock>
    </>
  );
}
