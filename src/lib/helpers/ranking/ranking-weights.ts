import { ASSESSMENT_EVAL_CATALOG } from "@/lib/constants/assessment-evals";
import { RANKING_WEIGHT_PRESETS } from "@/lib/constants/ranking";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { RankingWeightPreset } from "@/lib/enums/ranking";
import type { EffectiveRankingWeight } from "@/lib/types/ranking";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Read a stored preset back as the enum, defaulting to Balanced. */
export function toRankingWeightPreset(value: string): RankingWeightPreset {
  return (
    Object.values(RankingWeightPreset).find((entry) => entry === value) ??
    RankingWeightPreset.Balanced
  );
}

/** A preset's weights renormalised to sum to 1 over the given evals, in catalog order. */
export function toEffectiveRankingWeights(
  preset: RankingWeightPreset,
  evals: readonly AssessmentEval[] = Object.values(AssessmentEval),
): EffectiveRankingWeight[] {
  const weights = RANKING_WEIGHT_PRESETS[preset];
  const included = Object.values(AssessmentEval).filter((entry) =>
    evals.includes(entry),
  );
  const total = included.reduce((sum, entry) => sum + weights[entry], 0);
  return included.map((entry) => ({
    eval: entry,
    weight: total > 0 ? weights[entry] / total : 1 / included.length,
  }));
}

/** A preset's effective weights as one line, like "Code 60% · Steering 40%". */
export function describeRankingWeights(preset: RankingWeightPreset): string {
  return toEffectiveRankingWeights(preset)
    .map(
      (entry) =>
        `${ASSESSMENT_EVAL_CATALOG[entry.eval].label} ${Math.round(entry.weight * 100)}%`,
    )
    .join(" · ");
}
