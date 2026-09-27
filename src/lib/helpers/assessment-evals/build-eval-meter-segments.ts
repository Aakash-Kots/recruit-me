import { ASSESSMENT_EVAL_LEVEL_LABELS } from "@/lib/constants/assessment-evals";
import { EvalMeterSegmentTone } from "@/lib/enums/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The five meter segments for a level, all absent when there is no level to draw. */
export function buildEvalMeterSegments(level: number | null): EvalMeterSegmentTone[] {
  return ASSESSMENT_EVAL_LEVEL_LABELS.map((_, index) => {
    if (level === null) return EvalMeterSegmentTone.Absent;
    return index < level ? EvalMeterSegmentTone.Filled : EvalMeterSegmentTone.Track;
  });
}
