import { ArrowRight, Gauge } from "@phosphor-icons/react/ssr";
import { EvalTileButton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-controls";
import { EvalRunPillLabel } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-run-pill-label";
import { QueueableEval } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/queueable-eval";
import {
  ASSESSMENT_EVAL_ADVISORY_COPY,
  ASSESSMENT_EVAL_LEVEL_LABELS,
} from "@/lib/constants/assessment-evals";
import {
  ASSESSMENT_COLLECTED_STATUSES,
  ASSESSMENT_LIVE_STATUSES,
} from "@/lib/constants/assessments";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import type { AssessmentStatus } from "@/lib/enums/assessments";
import { toEvalRunPill } from "@/lib/helpers/assessment-evals/to-eval-run-pill";
import type {
  AssessmentEvalBoard,
  AssessmentEvalView,
} from "@/lib/types/assessment-evals";
import type { AssessmentSectionPill } from "@/lib/types/assessments";
import { EvalLevelMeter } from "@/shared-components/eval-level-meter";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentEvalBandProps = {
  status: AssessmentStatus;
  board: AssessmentEvalBoard;
  isManager: boolean;
};

type EvalTileProps = {
  view: AssessmentEvalView;
};

/** What a tile says under its heading: a level with its summary, or a status note. */
type EvalTileReading = {
  level: number | null;
  headline: string | null;
  note: string | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function readEvalTile({ run }: AssessmentEvalView): EvalTileReading {
  if (run === null) return { level: null, headline: null, note: null };
  switch (run.status) {
    case AssessmentEvalRunStatus.Completed:
      return {
        level: run.level,
        headline: `Level ${run.level} · ${run.levelLabel}`,
        note: run.summary,
      };
    case AssessmentEvalRunStatus.CitationFailed:
      return { level: null, headline: null, note: "No verified result." };
    case AssessmentEvalRunStatus.Failed:
      return { level: null, headline: null, note: "No result stored." };
    case AssessmentEvalRunStatus.Skipped:
    case AssessmentEvalRunStatus.NotAssessable:
      return { level: null, headline: null, note: run.reason };
    default:
      return { level: null, headline: null, note: null };
  }
}

// Names the tile the way a sighted reader takes it in: the eval, then its level
// or state, so every tile announces something even without a result.
function toTileAccessibleName(
  view: AssessmentEvalView,
  pill: AssessmentSectionPill | null,
): string {
  const { run, label } = view;
  const reading =
    run?.status === AssessmentEvalRunStatus.Completed
      ? `level ${run.level} of ${ASSESSMENT_EVAL_LEVEL_LABELS.length}, ${run.levelLabel}`
      : null;
  const parts = [label, reading, pill?.label].filter((part) => part !== null);
  return `${parts.join(", ")}. Open details`;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function EvalTile({ view }: EvalTileProps) {
  const pill = toEvalRunPill(view);
  const { level, headline, note } = readEvalTile(view);

  return (
    <EvalTileButton
      eval={view.eval}
      accessibleName={toTileAccessibleName(view, pill)}
    >
      <span className="flex items-center gap-2">
        <span className="text-sm font-medium">{view.label}</span>
        {pill === null ? null : (
          <span className="ml-auto">
            <EvalRunPillLabel view={view} pill={pill} />
          </span>
        )}
      </span>
      <span className="flex items-center gap-2.5">
        <EvalLevelMeter level={level} />
        {headline === null ? null : (
          <span className="text-sm font-medium tabular-nums">{headline}</span>
        )}
      </span>
      {note === null ? null : (
        <span className="text-muted-foreground line-clamp-2 text-sm text-pretty">
          {note}
        </span>
      )}
      <span className="text-muted-foreground mt-auto inline-flex items-center gap-1 self-end pt-1 text-xs font-medium">
        Details
        <ArrowRight aria-hidden className="size-3" />
      </span>
    </EvalTileButton>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A band of equal tiles rather than a fifth board card: evals answer what a model
// judged, not what happened, and side-by-side tiles never read as a total.
/** The eval scorecard above the answer board, one tile per visible eval. */
export function AssessmentEvalBand({
  status,
  board,
  isManager,
}: AssessmentEvalBandProps) {
  if (board.evals.length === 0) return null;

  if (ASSESSMENT_LIVE_STATUSES.includes(status)) {
    return (
      <p className="text-muted-foreground flex items-center gap-2 text-sm text-pretty">
        <Gauge aria-hidden className="size-4 shrink-0" />
        Evals run when work is collected:{" "}
        {board.evals.map((view) => view.label).join(" · ")}
      </p>
    );
  }

  if (!ASSESSMENT_COLLECTED_STATUSES.includes(status)) return null;

  return (
    <section
      aria-labelledby="assessment-evals-heading"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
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
        <p className="text-muted-foreground text-xs">
          {ASSESSMENT_EVAL_ADVISORY_COPY}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {board.evals.map((view) => (
          <QueueableEval
            key={view.eval}
            view={view}
            isManager={isManager}
            render={(shown) => <EvalTile view={shown} />}
          />
        ))}
      </div>
    </section>
  );
}
