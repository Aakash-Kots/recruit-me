import {
  PROMPT_QUALITY_DIMENSION_LABELS,
  WORKBENCH_PROMPT_SCORE_MAX,
} from "@/lib/constants/workbench";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  PromptQualityDimensionKey,
  PromptQualityDimensionMeans,
} from "@/lib/types/workbench";
import { ScoreBarList } from "@/shared-components/score-bar-list";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PromptDimensionBarsProps = {
  dimensions: PromptQualityDimensionMeans;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The mean score on each prompt-quality dimension as bars, captioned with how many prompts were scored. */
export function PromptDimensionBars({ dimensions }: PromptDimensionBarsProps) {
  const keys = Object.keys(
    PROMPT_QUALITY_DIMENSION_LABELS,
  ) as PromptQualityDimensionKey[];
  return (
    <section aria-label="Prompt quality" className="flex flex-col gap-2">
      <h3 className="text-muted-foreground text-xs">
        Prompt quality by dimension ·{" "}
        {pluralize(dimensions.scoredCount, "scored prompt")}
      </h3>
      <ScoreBarList
        aria-label="Mean prompt quality by dimension"
        max={WORKBENCH_PROMPT_SCORE_MAX}
        rows={keys.map((key) => ({
          id: key,
          label: PROMPT_QUALITY_DIMENSION_LABELS[key],
          score: dimensions.means[key],
        }))}
      />
    </section>
  );
}
