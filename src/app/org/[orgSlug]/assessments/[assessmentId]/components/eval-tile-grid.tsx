import { ArrowRight, Gauge, Warning } from "@phosphor-icons/react/ssr";
import { EvalTileButton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-controls";
import { EvalReportLiveRefresh } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-live-refresh";
import { EvalTileRadar } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-tile-radar";
import { QueueableEval } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/queueable-eval";
import { ASSESSMENT_EVAL_LEVEL_LABELS } from "@/lib/constants/assessment-evals";
import { CODE_TASK_TYPE_POLICIES } from "@/lib/constants/code-task-types";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import { CodeTaskType } from "@/lib/enums/assessments";
import { TourTarget } from "@/lib/enums/onboarding";
import { splitLeadSentence } from "@/lib/helpers/assessment-evals/split-lead-sentence";
import { toEvalRunPill } from "@/lib/helpers/assessment-evals/to-eval-run-pill";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { describeSteeringRateLine } from "@/lib/helpers/eval-incidents/steering-report";
import type {
  AssessmentEvalDimensionView,
  AssessmentEvalView,
} from "@/lib/types/assessment-evals";
import type { AssessmentSectionPill } from "@/lib/types/assessments";
import { EvalLevelMeter } from "@/shared-components/eval-level-meter";
import { EvalRunPillLabel } from "@/shared-components/eval-run-pill-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalTileGridProps = {
  evals: AssessmentEvalView[];
  isManager: boolean;
  /** The candidate is still working, so no eval has anything to judge yet. */
  isAwaitingWork: boolean;
  /** The eval whose tile the eval-review tour asks the viewer to open. */
  tourEval: AssessmentEval | null;
};

type EvalTileProps = {
  view: AssessmentEvalView;
  isTourTarget: boolean;
};

/** What a tile says under its heading: a level with its headline, or a status note. */
type EvalTileReading = {
  level: number | null;
  levelLabel: string | null;
  text: string | null;
  /** Steering only: how often the candidate caught what mattered, shown even in calibration. */
  rateLine: string | null;
  concernCount: number;
  /** Empty unless the run completed. */
  dimensions: AssessmentEvalDimensionView[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Fewer spokes than this draw a line, not a shape.
const RADAR_MIN_DIMENSIONS = 3;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function readEvalTile({
  eval: evalKey,
  run,
}: AssessmentEvalView): EvalTileReading {
  const empty = {
    level: null,
    levelLabel: null,
    text: null,
    rateLine: null,
    concernCount: 0,
    dimensions: [],
  };
  if (run === null) return empty;
  switch (run.status) {
    case AssessmentEvalRunStatus.Completed: {
      const rateLine =
        evalKey === AssessmentEval.Steering
          ? describeSteeringRateLine(run.dimensions)
          : null;
      // An eval in calibration shows its summary but no level, so no shape either.
      if (run.isInCalibration) {
        return {
          ...empty,
          text: splitLeadSentence(run.summary).lead,
          rateLine,
          concernCount: run.concerns.length,
        };
      }
      return {
        level: run.level,
        levelLabel: `${run.levelLabel} · ${run.level} of ${ASSESSMENT_EVAL_LEVEL_LABELS.length}`,
        text: splitLeadSentence(run.summary).lead,
        rateLine,
        concernCount: run.concerns.length,
        dimensions: run.dimensions,
      };
    }
    case AssessmentEvalRunStatus.CitationFailed:
      return { ...empty, text: "No verified result." };
    case AssessmentEvalRunStatus.Failed:
      return { ...empty, text: "No result stored." };
    case AssessmentEvalRunStatus.Skipped:
    case AssessmentEvalRunStatus.NotAssessable:
      return { ...empty, text: run.reason };
    default:
      return empty;
  }
}

function isInFlight(view: AssessmentEvalView): boolean {
  return (
    view.run?.status === AssessmentEvalRunStatus.Pending ||
    view.run?.status === AssessmentEvalRunStatus.Running
  );
}

// "3 of 4 complete · 1 running", so the heading says whether the board is settled.
function describeBoardProgress(evals: AssessmentEvalView[]): string {
  const completed = evals.filter(
    (view) => view.run?.status === AssessmentEvalRunStatus.Completed,
  ).length;
  const running = evals.filter(isInFlight).length;
  return [
    `${completed} of ${evals.length} complete`,
    running === 0 ? null : `${running} running`,
  ]
    .filter((part) => part !== null)
    .join(" · ");
}

// Names the tile the way a sighted reader takes it in: the eval, then its level
// or state, so every tile announces something even without a result.
function toTileAccessibleName(
  view: AssessmentEvalView,
  pill: AssessmentSectionPill | null,
): string {
  const { run, label } = view;
  const reading =
    run?.status === AssessmentEvalRunStatus.Completed && !run.isInCalibration
      ? `level ${run.level} of ${ASSESSMENT_EVAL_LEVEL_LABELS.length}, ${run.levelLabel}`
      : null;
  const parts = [
    label,
    reading,
    pill?.label,
    readEvalTile(view).rateLine,
  ].filter((part) => part !== null);
  return `${parts.join(", ")}. Open report`;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function EvalTile({ view, isTourTarget }: EvalTileProps) {
  const pill = toEvalRunPill(view);
  const { level, levelLabel, text, rateLine, concernCount, dimensions } =
    readEvalTile(view);
  // General is what every Code eval was graded as before profiles, so only the
  // task-specific profiles are worth naming on the tile.
  const gradedAs = view.run?.codeProfile?.codeTaskType ?? CodeTaskType.General;

  return (
    <EvalTileButton
      eval={view.eval}
      accessibleName={toTileAccessibleName(view, pill)}
      tourTarget={isTourTarget ? TourTarget.EvalTile : undefined}
    >
      <span className="flex items-center gap-2">
        <span className="text-sm font-medium">{view.label}</span>
        {pill === null ? null : (
          <span className="ml-auto">
            <EvalRunPillLabel view={view} pill={pill} />
          </span>
        )}
      </span>
      {gradedAs === CodeTaskType.General ? null : (
        <span className="text-muted-foreground text-xs">
          Graded as {CODE_TASK_TYPE_POLICIES[gradedAs].label}
        </span>
      )}
      <span className="flex items-center gap-2.5">
        <EvalLevelMeter level={level} />
        {levelLabel === null ? null : (
          <span className="text-sm font-medium tabular-nums">{levelLabel}</span>
        )}
      </span>
      {dimensions.length < RADAR_MIN_DIMENSIONS ? null : (
        <EvalTileRadar dimensions={dimensions} />
      )}
      {text === null ? null : (
        <span className="text-muted-foreground line-clamp-2 text-sm text-pretty">
          {text}
        </span>
      )}
      {rateLine === null ? null : (
        <span className="text-xs font-medium tabular-nums">{rateLine}</span>
      )}
      <span className="text-muted-foreground mt-auto flex items-center gap-3 pt-1 text-xs font-medium">
        {concernCount === 0 ? null : (
          <span className="inline-flex items-center gap-1">
            <Warning aria-hidden className="size-3.5" />
            {pluralize(concernCount, "concern")}
          </span>
        )}
        <span className="group-hover/tile:text-foreground ml-auto inline-flex items-center gap-1 transition-colors">
          Open
          <ArrowRight
            aria-hidden
            className="size-3 transition-transform group-hover/tile:translate-x-0.5"
          />
        </span>
      </span>
    </EvalTileButton>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Tiles rather than the reports themselves, so the overview fits on one screen
// and each report opens in the inspector on demand.
/** The overview's eval scorecard: one tile per eval, each opening its report. */
export function EvalTileGrid({
  evals,
  isManager,
  isAwaitingWork,
  tourEval,
}: EvalTileGridProps) {
  if (evals.length === 0) return null;

  if (isAwaitingWork) {
    return (
      <p className="text-muted-foreground flex items-center gap-2 text-sm text-pretty">
        <Gauge aria-hidden className="size-4 shrink-0" />
        Evals run once the work is collected:{" "}
        {evals.map((view) => view.label).join(" · ")}
      </p>
    );
  }

  return (
    <section
      aria-labelledby="assessment-evals-heading"
      className="flex flex-col gap-3"
    >
      {evals.some(isInFlight) ? <EvalReportLiveRefresh /> : null}
      <div className="flex items-baseline justify-between gap-3">
        <h2
          id="assessment-evals-heading"
          className="flex items-center gap-2 text-sm font-medium"
        >
          <Gauge
            aria-hidden
            className="text-muted-foreground size-4 shrink-0"
          />
          Evals
        </h2>
        <span className="text-muted-foreground text-xs tabular-nums">
          {describeBoardProgress(evals)}
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {evals.map((view) => (
          <QueueableEval
            key={view.eval}
            view={view}
            isManager={isManager}
            render={(shown) => (
              <EvalTile view={shown} isTourTarget={view.eval === tourEval} />
            )}
          />
        ))}
      </div>
    </section>
  );
}
