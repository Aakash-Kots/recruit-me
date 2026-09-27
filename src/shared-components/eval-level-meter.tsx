import { ASSESSMENT_EVAL_LEVEL_LABELS } from "@/lib/constants/assessment-evals";
import {
  EvalLevelMeterSize,
  EvalMeterSegmentTone,
} from "@/lib/enums/assessment-evals";
import { buildEvalMeterSegments } from "@/lib/helpers/assessment-evals/build-eval-meter-segments";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalLevelMeterProps = {
  /** 1–5, or null when the run has no level to draw. */
  level: number | null;
  size?: EvalLevelMeterSize;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// One ramp step for the fill and a lighter one for the track: position carries
// the level, so no level is ever hue-coded or borrows a status colour.
const SEGMENT_TONE_CLASSES: Record<EvalMeterSegmentTone, string> = {
  [EvalMeterSegmentTone.Filled]: "bg-chart-4",
  [EvalMeterSegmentTone.Track]: "bg-chart-1",
  [EvalMeterSegmentTone.Absent]: "bg-muted border border-dashed border-border",
};

const SEGMENT_SIZE_CLASSES: Record<EvalLevelMeterSize, string> = {
  [EvalLevelMeterSize.Default]: "h-2 w-5",
  [EvalLevelMeterSize.Compact]: "h-1.5 w-2.5",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** An eval level as five segments on a fixed scale, dashed and empty when there is none. */
export function EvalLevelMeter({
  level,
  size = EvalLevelMeterSize.Default,
}: EvalLevelMeterProps) {
  const segments = buildEvalMeterSegments(level);

  return (
    <div
      role="meter"
      aria-label="Eval level"
      aria-valuemin={1}
      aria-valuemax={ASSESSMENT_EVAL_LEVEL_LABELS.length}
      aria-valuenow={level ?? undefined}
      aria-valuetext={
        level === null
          ? "No level"
          : `Level ${level} of ${ASSESSMENT_EVAL_LEVEL_LABELS.length}`
      }
      className="flex shrink-0 items-center gap-0.5"
    >
      {segments.map((tone, index) => (
        <span
          key={index}
          className={cn(
            "rounded-full",
            SEGMENT_SIZE_CLASSES[size],
            SEGMENT_TONE_CLASSES[tone],
          )}
        />
      ))}
    </div>
  );
}
