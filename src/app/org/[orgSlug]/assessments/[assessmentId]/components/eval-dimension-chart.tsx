"use client";

import { Bar, BarChart, XAxis, YAxis } from "recharts";
import type { TooltipContentProps } from "recharts";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
} from "@/shadcn-components/chart";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One graded dimension as the chart draws it. */
type EvalDimensionChartRow = {
  label: string;
  level: number;
  descriptor: string | null;
};

type EvalDimensionChartProps = {
  rows: EvalDimensionChartRow[];
};

type DimensionTooltipProps = Pick<
  TooltipContentProps<number, string>,
  "active" | "payload"
>;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DIMENSION_CHART_CONFIG = {
  level: { label: "Level", color: "var(--chart-4)" },
} satisfies ChartConfig;

const LEVEL_TICKS = [1, 2, 3, 4, 5];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function DimensionTooltip({ active, payload }: DimensionTooltipProps) {
  const row = payload?.[0]?.payload as EvalDimensionChartRow | undefined;
  if (active !== true || row === undefined) return null;

  return (
    <div className="bg-background flex max-w-64 flex-col gap-1 rounded-lg border px-2.5 py-1.5 text-xs shadow-xl">
      <span className="font-medium">
        {row.label} · {row.level}
      </span>
      {row.descriptor === null ? null : (
        <span className="text-muted-foreground text-pretty">
          {row.descriptor}
        </span>
      )}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The domain is pinned to the level scale, so a level 2 never fills half the
// track just because it is the highest the run gave.
/** A run's dimensions as horizontal bars on the fixed one-to-five level scale. */
export function EvalDimensionChart({ rows }: EvalDimensionChartProps) {
  return (
    <ChartContainer
      config={DIMENSION_CHART_CONFIG}
      className="aspect-auto w-full"
      style={{ height: rows.length * 36 + 24 }}
    >
      <BarChart
        accessibilityLayer
        data={rows}
        layout="vertical"
        margin={{ left: 0, right: 8, top: 0, bottom: 0 }}
      >
        <XAxis
          type="number"
          domain={[0, 5]}
          ticks={LEVEL_TICKS}
          tickLine={false}
          axisLine={false}
          fontSize={11}
        />
        <YAxis
          type="category"
          dataKey="label"
          width={150}
          tickLine={false}
          axisLine={false}
          fontSize={12}
        />
        <ChartTooltip cursor={false} content={DimensionTooltip} />
        <Bar
          dataKey="level"
          fill="var(--color-level)"
          radius={4}
          barSize={14}
          background={{ fill: "var(--chart-1)", radius: 4 }}
          isAnimationActive={false}
        />
      </BarChart>
    </ChartContainer>
  );
}
