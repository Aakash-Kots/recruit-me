import { BriefInsightsReveal } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/insights/components/brief-insights-reveal";
import {
  BRIEF_COHORT_SEGMENT_LABELS,
  BRIEF_FUNNEL_OUTCOME_LABELS,
  BRIEF_FUNNEL_OUTCOME_SEGMENTS,
} from "@/lib/constants/assessments";
import { BriefCohortSegment, BriefFunnelOutcome } from "@/lib/enums/assessments";
import { formatCohortTurnaround } from "@/lib/helpers/assessments/format-cohort-turnaround";
import type { BriefCohortTimeSummary } from "@/lib/types/assessments";
import { ListBox } from "@/shared-components/list-box";
import { MetricTile } from "@/shared-components/metric-tile";
import { MetricTileGrid } from "@/shared-components/metric-tile-grid";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefCohortTilesProps = {
  outcomeCounts: Record<BriefFunnelOutcome, number>;
  time: BriefCohortTimeSummary;
};

type CohortTile = {
  label: string;
  value: string;
  detail: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const IN_PROGRESS_OUTCOMES = [
  BriefFunnelOutcome.AwaitingAccept,
  BriefFunnelOutcome.AwaitingStart,
  BriefFunnelOutcome.Working,
] as const;

const DID_NOT_FINISH_OUTCOMES = Object.values(BriefFunnelOutcome).filter(
  (outcome) =>
    BRIEF_FUNNEL_OUTCOME_SEGMENTS[outcome] === BriefCohortSegment.DidNotFinish,
);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function sumOutcomes(
  outcomeCounts: Record<BriefFunnelOutcome, number>,
  outcomes: readonly BriefFunnelOutcome[],
): number {
  return outcomes.reduce((total, outcome) => total + outcomeCounts[outcome], 0);
}

// Timed wins the tile when the view holds both formats, with turnaround riding
// along as a second detail sentence; nothing measurable reads as a dash.
function toTimeTile({ timed, medianTurnaroundMs }: BriefCohortTimeSummary): CohortTile {
  const turnaround =
    medianTurnaroundMs === null ? null : formatCohortTurnaround(medianTurnaroundMs);
  if (timed === null) {
    return {
      label: "Turnaround",
      value: turnaround ?? "—",
      detail: turnaround === null ? null : "median, accepted to submitted",
    };
  }

  const earlyFinish =
    timed.medianEarlyFinishMinutes !== null && timed.sharedLimitMinutes !== null
      ? `median early finish ${Math.round(timed.medianEarlyFinishMinutes)} min`
      : timed.medianEarlyFinishShare === null
        ? null
        : `median early finish at ${Math.round(timed.medianEarlyFinishShare * 100)}% of limit`;
  return {
    label:
      timed.sharedLimitMinutes === null
        ? "Time used"
        : `Time used · ${timed.sharedLimitMinutes} min limit`,
    value: `${timed.timeUpCount} of ${timed.collectedCount}`,
    detail: [
      "hit time-up",
      earlyFinish,
      turnaround === null ? null : `take-home turnaround ${turnaround}`,
    ]
      .filter((part): part is string => part !== null)
      .join(" · "),
  };
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Plain numbers, not filters: the list's segment control does the filtering.
// Every outcome stays in the line, zero or not, so the three parts add up to Sent.
/** The cohort's headline tiles and the one line that accounts for everyone who didn't finish. */
export function BriefCohortTiles({ outcomeCounts, time }: BriefCohortTilesProps) {
  const sentCount = sumOutcomes(outcomeCounts, Object.values(BriefFunnelOutcome));
  const collectedCount = outcomeCounts[BriefFunnelOutcome.Collected];
  const inProgressDetail = IN_PROGRESS_OUTCOMES.filter(
    (outcome) => outcomeCounts[outcome] > 0,
  )
    .map(
      (outcome) =>
        `${outcomeCounts[outcome]} ${BRIEF_FUNNEL_OUTCOME_LABELS[outcome].toLowerCase()}`,
    )
    .join(" · ");
  const tiles: CohortTile[] = [
    { label: "Sent", value: String(sentCount), detail: null },
    {
      label: BRIEF_COHORT_SEGMENT_LABELS[BriefCohortSegment.Collected],
      value: String(collectedCount),
      detail:
        sentCount === 0
          ? null
          : `${Math.round((collectedCount / sentCount) * 100)}% of sent`,
    },
    {
      label: BRIEF_COHORT_SEGMENT_LABELS[BriefCohortSegment.InProgress],
      value: String(sumOutcomes(outcomeCounts, IN_PROGRESS_OUTCOMES)),
      detail: inProgressDetail.length === 0 ? null : inProgressDetail,
    },
    toTimeTile(time),
  ];
  const didNotFinishLine = [
    `${BRIEF_COHORT_SEGMENT_LABELS[BriefCohortSegment.DidNotFinish]} ${sumOutcomes(outcomeCounts, DID_NOT_FINISH_OUTCOMES)}`,
    ...DID_NOT_FINISH_OUTCOMES.map(
      (outcome) =>
        `${BRIEF_FUNNEL_OUTCOME_LABELS[outcome]} ${outcomeCounts[outcome]}`,
    ),
  ].join(" · ");

  return (
    <div className="flex flex-col gap-3">
      <ListBox>
        <MetricTileGrid columns={4}>
          {tiles.map((tile, index) => (
            // Keyed by slot: the time tile's label changes with the version,
            // and a new key would remount it and replay the fade.
            <BriefInsightsReveal key={index} position={index}>
              <MetricTile label={tile.label} value={tile.value} detail={tile.detail} />
            </BriefInsightsReveal>
          ))}
        </MetricTileGrid>
      </ListBox>

      <BriefInsightsReveal position={tiles.length}>
        <p className="text-muted-foreground text-sm tabular-nums">
          {didNotFinishLine}
        </p>
      </BriefInsightsReveal>
    </div>
  );
}
