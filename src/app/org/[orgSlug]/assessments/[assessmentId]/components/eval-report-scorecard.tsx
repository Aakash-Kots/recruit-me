import { CaretRight } from "@phosphor-icons/react/ssr";
import { EvalEvidenceChipRow } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-evidence-chip-row";
import {
  ASSESSMENT_EVAL_LEVEL_LABELS,
  EVAL_DIMENSION_UNLEVELLED_LABEL,
  EVAL_DISTRIBUTION_BUCKET_LABELS,
} from "@/lib/constants/assessment-evals";
import {
  EvalDistributionBucket,
  EvalLevelMeterSize,
} from "@/lib/enums/assessment-evals";
import { TourTarget } from "@/lib/enums/onboarding";
import { describeSteeringRate } from "@/lib/helpers/eval-incidents/steering-report";
import type {
  EvalCalibrationLevels,
  EvalEvidenceChipContext,
  EvalReportDimension,
} from "@/lib/types/assessment-evals";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";
import { EvalLevelMeter } from "@/shared-components/eval-level-meter";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalReportScorecardProps = {
  dimensions: EvalReportDimension[];
  calibrationLevels: EvalCalibrationLevels | null;
  chipContext: EvalEvidenceChipContext;
};

type DimensionRowProps = {
  entry: EvalReportDimension;
  isLevelHidden: boolean;
  chipContext: EvalEvidenceChipContext;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Folded, a row is its level and one-sentence takeaway; the rest of the
// rationale and the evidence wait until the reviewer opens it.
function DimensionRow({
  entry,
  isLevelHidden,
  chipContext,
}: DimensionRowProps) {
  const { dimension, rationale, evidence } = entry;
  const rateWords = describeSteeringRate(dimension);

  return (
    <Collapsible className="border-b last:border-b-0">
      <CollapsibleTrigger className="group hover:bg-muted/50 focus-visible:ring-ring/50 flex w-full cursor-pointer items-start gap-3 rounded-lg px-2 py-3 text-left transition-colors outline-none focus-visible:ring-[3px]">
        <CaretRight
          aria-hidden
          className="text-muted-foreground mt-1 size-3.5 shrink-0 transition-transform group-data-[state=open]:rotate-90"
        />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-sm font-medium">{dimension.label}</span>
            <span className="ml-auto flex items-center gap-2">
              {dimension.level === null ? null : (
                <EvalLevelMeter
                  level={dimension.level}
                  size={EvalLevelMeterSize.Compact}
                />
              )}
              <span className="text-muted-foreground w-24 text-xs tabular-nums">
                {isLevelHidden
                  ? EVAL_DISTRIBUTION_BUCKET_LABELS[
                      EvalDistributionBucket.InCalibration
                    ]
                  : dimension.level === null
                    ? EVAL_DIMENSION_UNLEVELLED_LABEL
                    : (ASSESSMENT_EVAL_LEVEL_LABELS[dimension.level - 1] ??
                      `Level ${dimension.level}`)}
              </span>
            </span>
          </span>
          {rateWords === null ? null : (
            <span className="text-sm tabular-nums">
              {rateWords.headline}
              {rateWords.partialNote === null
                ? null
                : ` · ${rateWords.partialNote}`}
              {rateWords.unknownNote === null ? null : (
                <span className="text-muted-foreground">
                  {" "}
                  · {rateWords.unknownNote}
                </span>
              )}
            </span>
          )}
          <span className="text-muted-foreground text-sm text-pretty">
            {rationale.lead}
          </span>
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-3 pr-2 pb-4 pl-8.5">
        {rationale.rest === null ? null : (
          <p className="text-sm text-pretty">{rationale.rest}</p>
        )}
        {dimension.descriptor === null ? null : (
          <p className="text-muted-foreground text-xs text-pretty">
            What level {dimension.level} means: {dimension.descriptor}
          </p>
        )}
        <EvalEvidenceChipRow evidence={evidence} chipContext={chipContext} />
      </CollapsibleContent>
    </Collapsible>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A calibrating dimension that was levelled reads "In calibration"; only one
// too few incidents counted toward reads as not enough evidence.
/** An eval report's graded dimensions in rubric order, each a row that opens onto its rationale and evidence. */
export function EvalReportScorecard({
  dimensions,
  calibrationLevels,
  chipContext,
}: EvalReportScorecardProps) {
  if (dimensions.length === 0) return null;

  return (
    <section
      id="dimensions"
      aria-labelledby="dimensions-heading"
      data-tour={TourTarget.EvalReportScorecard}
      className="flex scroll-mt-18 flex-col gap-2"
    >
      <h2 id="dimensions-heading" className="text-base font-semibold">
        Dimensions
      </h2>
      <div className="rounded-xl border px-2">
        {dimensions.map((entry) => (
          <DimensionRow
            key={entry.dimension.key}
            entry={entry}
            isLevelHidden={
              (calibrationLevels?.dimensions.find(
                (hidden) => hidden.key === entry.dimension.key,
              )?.level ?? null) !== null
            }
            chipContext={chipContext}
          />
        ))}
      </div>
    </section>
  );
}
