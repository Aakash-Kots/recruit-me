"use client";

import {
  type BaseTickContentProps,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  type TooltipContentProps,
} from "recharts";
import {
  ASSESSMENT_EVAL_LEVEL_LABELS,
  EVAL_DIMENSION_UNLEVELLED_LABEL,
} from "@/lib/constants/assessment-evals";
import type { AssessmentEvalDimensionView } from "@/lib/types/assessment-evals";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
} from "@/shadcn-components/chart";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalTileRadarProps = {
  dimensions: AssessmentEvalDimensionView[];
};

/** One dimension's spoke on the radar. */
type RadarPoint = {
  label: string;
  level: number;
  levelLabel: string;
};

type RadarTooltipProps = Pick<
  TooltipContentProps<number, string>,
  "active" | "payload"
>;

type SplitLabel = {
  first: string;
  second: string | null;
};

/** Where a spoke label's first line sits against its anchor point. */
type SpokeLabelPlacement = {
  baseline: "auto" | "central" | "hanging";
  firstLineOffset: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RADAR_CHART_CONFIG = {
  level: { label: "Level", color: "var(--chart-4)" },
} satisfies ChartConfig;

const LEVEL_COUNT = ASSESSMENT_EVAL_LEVEL_LABELS.length;

// An unlevelled dimension sits at the centre, with its label saying why.
const UNLEVELLED_RADAR_LEVEL = 0;

// A spoke label longer than this wraps onto a second line at its middlemost space.
const LABEL_WRAP_CHARS = 12;

const LABEL_LINE_HEIGHT_PX = 12;

// Spokes whose angle's sine is past this read as above or below the centre; the rest sit beside it.
const SPOKE_VERTICAL_SINE = 0.3;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toRadarPoints(
  dimensions: AssessmentEvalDimensionView[],
): RadarPoint[] {
  return dimensions.map((dimension) =>
    dimension.level === null
      ? {
          label: dimension.label,
          level: UNLEVELLED_RADAR_LEVEL,
          levelLabel: EVAL_DIMENSION_UNLEVELLED_LABEL,
        }
      : {
          label: dimension.label,
          level: dimension.level,
          levelLabel:
            ASSESSMENT_EVAL_LEVEL_LABELS[dimension.level - 1] ??
            `Level ${dimension.level}`,
        },
  );
}

function splitLabel(label: string): SplitLabel {
  if (label.length <= LABEL_WRAP_CHARS) return { first: label, second: null };
  const middle = label.length / 2;
  const breakAt = [...label].reduce<number>(
    (best, char, index) =>
      char === " " &&
      (best === -1 || Math.abs(index - middle) < Math.abs(best - middle))
        ? index
        : best,
    -1,
  );
  if (breakAt === -1) return { first: label, second: null };
  return {
    first: label.slice(0, breakAt),
    second: label.slice(breakAt + 1),
  };
}

// Labels above the centre grow upward and those below grow downward, so a
// wrapped label never runs into the grid it names.
function placeSpokeLabel(
  angleDegrees: number,
  lineCount: number,
): SpokeLabelPlacement {
  const sine = Math.sin((angleDegrees * Math.PI) / 180);
  const extraLines = lineCount - 1;
  if (sine > SPOKE_VERTICAL_SINE)
    return {
      baseline: "auto",
      firstLineOffset: -extraLines * LABEL_LINE_HEIGHT_PX,
    };
  if (sine < -SPOKE_VERTICAL_SINE)
    return { baseline: "hanging", firstLineOffset: 0 };
  return {
    baseline: "central",
    firstLineOffset: (-extraLines * LABEL_LINE_HEIGHT_PX) / 2,
  };
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function SpokeLabel({ x, y, textAnchor, payload }: BaseTickContentProps) {
  const { first, second } = splitLabel(String(payload.value));
  const { baseline, firstLineOffset } = placeSpokeLabel(
    payload.coordinate,
    second === null ? 1 : 2,
  );

  return (
    <text
      x={x}
      y={y}
      textAnchor={textAnchor}
      dominantBaseline={baseline}
      className="fill-muted-foreground text-[10px]"
    >
      <tspan x={x} dy={firstLineOffset}>
        {first}
      </tspan>
      {second === null ? null : (
        <tspan x={x} dy={LABEL_LINE_HEIGHT_PX}>
          {second}
        </tspan>
      )}
    </text>
  );
}

function RadarTooltip({ active, payload }: RadarTooltipProps) {
  const point = payload?.[0]?.payload as RadarPoint | undefined;
  if (active !== true || point === undefined) return null;

  return (
    <div className="bg-background rounded-lg border px-2.5 py-1.5 text-xs shadow-xl">
      <span className="font-medium">{point.label}</span>
      <span className="text-muted-foreground">
        {" "}
        · Level {point.level} · {point.levelLabel}
      </span>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Rings at each level on a fixed 0–5 scale, so tile shapes compare side by
// side. It sits inside the tile's button, which names the tile, so the chart
// stays out of the tab order and the accessibility tree.
/** A completed eval's dimension levels as one radar shape on its overview tile. */
export function EvalTileRadar({ dimensions }: EvalTileRadarProps) {
  return (
    <span aria-hidden className="block w-full">
      <ChartContainer
        config={RADAR_CHART_CONFIG}
        className="aspect-auto h-40 w-full"
      >
        <RadarChart
          data={toRadarPoints(dimensions)}
          outerRadius={42}
          margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
        >
          <ChartTooltip cursor={false} content={RadarTooltip} />
          <PolarGrid gridType="polygon" />
          <PolarRadiusAxis
            domain={[0, LEVEL_COUNT]}
            tickCount={LEVEL_COUNT + 1}
            tick={false}
            axisLine={false}
          />
          <PolarAngleAxis dataKey="label" tick={SpokeLabel} />
          <Radar
            dataKey="level"
            fill="var(--color-level)"
            fillOpacity={0.2}
            stroke="var(--color-level)"
            strokeWidth={1.5}
            dot={{ r: 2.5, fillOpacity: 1 }}
            isAnimationActive={false}
          />
        </RadarChart>
      </ChartContainer>
    </span>
  );
}
