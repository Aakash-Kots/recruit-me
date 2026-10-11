"use client";

import { useId } from "react";
import {
  RANKING_WEIGHT_PRESET_DESCRIPTIONS,
  RANKING_WEIGHT_PRESET_LABELS,
  RANKING_WEIGHT_PRESET_ORDER,
} from "@/lib/constants/ranking";
import type { RankingWeightPreset } from "@/lib/enums/ranking";
import {
  describeRankingWeights,
  toRankingWeightPreset,
} from "@/lib/helpers/ranking/ranking-weights";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";
import { Label } from "@/shadcn-components/label";
import { RadioGroup, RadioGroupItem } from "@/shadcn-components/radio-group";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentRankingFieldsProps = {
  value: RoleAssessmentSettingsDraft;
  onChange: (next: RoleAssessmentSettingsDraft) => void;
};

type RankingPresetCardProps = {
  idPrefix: string;
  preset: RankingWeightPreset;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function RankingPresetCard({ idPrefix, preset }: RankingPresetCardProps) {
  const itemId = `${idPrefix}-ranking-${preset}`;

  return (
    <Label
      htmlFor={itemId}
      className="border-border has-data-[state=checked]:border-primary has-data-[state=checked]:bg-accent/40 hover:border-primary flex cursor-pointer flex-col items-stretch gap-2 rounded-xl border p-4 font-normal transition-colors"
    >
      <span className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">
          {RANKING_WEIGHT_PRESET_LABELS[preset]}
        </span>
        <RadioGroupItem id={itemId} value={preset} className="cursor-pointer" />
      </span>
      <span className="text-muted-foreground text-xs text-pretty">
        {RANKING_WEIGHT_PRESET_DESCRIPTIONS[preset]}
      </span>
      <span className="text-muted-foreground text-xs tabular-nums">
        {describeRankingWeights(preset)}
      </span>
    </Label>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The preset is read live, so changing it later re-ranks every submission
// without touching what candidates were sent.
/** How the Candidates tab weighs each eval when it ranks submissions, as a row of preset cards. */
export function AssessmentRankingFields({
  value,
  onChange,
}: AssessmentRankingFieldsProps) {
  const idPrefix = useId();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-medium">Ranking</span>
        <p className="text-muted-foreground text-xs text-pretty">
          How submissions are weighed when the Candidates tab ranks them. You
          can change it there at any time.
        </p>
      </div>
      <RadioGroup
        aria-label="Ranking weights"
        value={value.rankingWeightPreset}
        className="grid gap-3 sm:grid-cols-3"
        onValueChange={(selected) =>
          onChange({
            ...value,
            rankingWeightPreset: toRankingWeightPreset(selected),
          })
        }
      >
        {RANKING_WEIGHT_PRESET_ORDER.map((preset) => (
          <RankingPresetCard key={preset} idPrefix={idPrefix} preset={preset} />
        ))}
      </RadioGroup>
    </div>
  );
}
