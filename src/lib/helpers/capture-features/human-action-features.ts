import { WORKBENCH_REVIEW_MIN_DWELL_MS } from "@/lib/constants/workbench";
import {
  AgentTurnOutcome,
  CaptureCapability,
  CaptureMetricName,
  HumanActionKind,
} from "@/lib/enums/capture";
import type {
  AgentTurnRow,
  CaptureFeature,
  CaptureRowSet,
  HumanActionRow,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IsTurnReviewedInput = {
  turn: AgentTurnRow;
  /** The session's next prompt, or null after its last turn. */
  nextStartedAt: Date | null;
  reviews: readonly HumanActionRow[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toActions(
  rows: CaptureRowSet,
  kind: HumanActionKind,
): HumanActionRow[] {
  return rows.humanActions.filter((action) => action.kind === kind);
}

// A whole-panel dwell is a review; a single file's view is part of one.
function toPanelReviews(rows: CaptureRowSet): HumanActionRow[] {
  return toActions(rows, HumanActionKind.DiffViewed).filter(
    ({ path }) => path === null,
  );
}

// An idle spell that never ended counts no idle time.
function toIdleMs(rows: CaptureRowSet): number {
  return toActions(rows, HumanActionKind.Idle).reduce(
    (sum, { durationMs }) => sum + (durationMs ?? 0),
    0,
  );
}

function isTurnReviewed({
  turn,
  nextStartedAt,
  reviews,
}: IsTurnReviewedInput): boolean {
  const { endedAt } = turn;
  return (
    endedAt !== null &&
    reviews.some(
      (review) =>
        (review.durationMs ?? 0) >= WORKBENCH_REVIEW_MIN_DWELL_MS &&
        review.endedAt !== null &&
        review.endedAt > endedAt &&
        (nextStartedAt === null || review.startedAt < nextStartedAt),
    )
  );
}

// Each completed turn is checked against the dwells between its end and the
// session's next prompt, so one long review never credits two turns' worth.
function toReviewAfterTurnRate(rows: CaptureRowSet): number | null {
  const reviews = toPanelReviews(rows);
  const sessionTurns = [
    ...Map.groupBy(rows.turns, ({ sessionId }) => sessionId).values(),
  ].map((turns) =>
    turns.toSorted(
      (left, right) => left.startedAt.getTime() - right.startedAt.getTime(),
    ),
  );
  const completed = sessionTurns.flatMap((turns) =>
    turns.flatMap((turn, index) =>
      turn.outcome === AgentTurnOutcome.Completed
        ? [
            {
              turn,
              nextStartedAt: turns[index + 1]?.startedAt ?? null,
              reviews,
            },
          ]
        : [],
    ),
  );
  if (completed.length === 0) return null;
  return Math.min(
    1,
    completed.filter(isTurnReviewed).length / completed.length,
  );
}

// /////////////////////////////////////////////
/* Features */
// /////////////////////////////////////////////

/** The rule metrics read off what the candidate did in their editor. */
export const HUMAN_ACTION_FEATURES: readonly CaptureFeature[] = [
  {
    name: CaptureMetricName.ManualSaveCount,
    version: 1,
    requires: CaptureCapability.Saves,
    compute: (rows) => toActions(rows, HumanActionKind.FileSaved).length,
  },
  {
    name: CaptureMetricName.TerminalCommandCount,
    version: 1,
    requires: CaptureCapability.Terminal,
    compute: (rows) => toActions(rows, HumanActionKind.TerminalCommand).length,
  },
  {
    name: CaptureMetricName.IdleMs,
    version: 1,
    requires: CaptureCapability.Idle,
    compute: toIdleMs,
  },
  {
    name: CaptureMetricName.ActiveMs,
    version: 1,
    requires: CaptureCapability.Idle,
    compute: (rows, { startedAt, endedAt }) =>
      Math.max(0, endedAt.getTime() - startedAt.getTime() - toIdleMs(rows)),
  },
  {
    name: CaptureMetricName.DiffReviewMs,
    version: 1,
    requires: CaptureCapability.DiffReview,
    compute: (rows) =>
      toPanelReviews(rows).reduce(
        (sum, { durationMs }) => sum + (durationMs ?? 0),
        0,
      ),
  },
  {
    name: CaptureMetricName.DiffReviewCount,
    version: 1,
    requires: CaptureCapability.DiffReview,
    compute: (rows) => toPanelReviews(rows).length,
  },
  {
    name: CaptureMetricName.ReviewAfterTurnRate,
    version: 1,
    requires: CaptureCapability.DiffReview,
    compute: toReviewAfterTurnRate,
  },
];
