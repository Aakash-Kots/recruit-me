"use client";

import { CaretDown } from "@phosphor-icons/react";
import {
  RANKING_WEIGHT_PRESET_LABELS,
  RANKING_WEIGHT_PRESET_ORDER,
} from "@/lib/constants/ranking";
import type { RankingWeightPreset } from "@/lib/enums/ranking";
import {
  describeRankingWeights,
  toRankingWeightPreset,
} from "@/lib/helpers/ranking/ranking-weights";
import { Button } from "@/shadcn-components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RankingPresetPickerProps = {
  value: RankingWeightPreset;
  onChange: (preset: RankingWeightPreset) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The ranking weight preset as a menu, each option naming the weights it applies. */
export function RankingPresetPicker({
  value,
  onChange,
}: RankingPresetPickerProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="cursor-pointer">
          <span className="text-muted-foreground">Weights:</span>
          {RANKING_WEIGHT_PRESET_LABELS[value]}
          <CaretDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>Rank submissions by</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(selected) => {
            const preset = toRankingWeightPreset(selected);
            if (preset !== value) onChange(preset);
          }}
        >
          {RANKING_WEIGHT_PRESET_ORDER.map((preset) => (
            <DropdownMenuRadioItem
              key={preset}
              value={preset}
              className="cursor-pointer flex-col items-start gap-0.5"
            >
              <span>{RANKING_WEIGHT_PRESET_LABELS[preset]}</span>
              <span className="text-muted-foreground text-xs tabular-nums">
                {describeRankingWeights(preset)}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
