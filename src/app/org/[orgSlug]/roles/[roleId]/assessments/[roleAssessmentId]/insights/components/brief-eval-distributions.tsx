"use client";

import { Bar, BarChart, XAxis, YAxis } from "recharts";
import type { TooltipContentProps } from "recharts";
import {
  ASSESSMENT_EVAL_LEVEL_LABELS,
  BRIEF_COHORT_MIN_COLLECTED_FOR_CHARTS,
  EVAL_DISTRIBUTION_BUCKET_LABELS,
  EVAL_DISTRIBUTION_LEVEL_BUCKETS,
  EVAL_DISTRIBUTION_OFF_LABEL,
  EVAL_DISTRIBUTION_UNSCORED_BUCKETS,
} from "@/lib/constants/assessment-evals";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  BriefEvalDistribution,
  BriefEvalDistributions,
} from "@/lib/types/assessment-evals";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
} from "@/shadcn-components/chart";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shadcn-components/table";
import { ListBox } from "@/shared-components/list-box";
import { SectionDisclosure } from "@/shared-components/section-disclosure";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefEvalDistributionsProps = {
  distributions: BriefEvalDistributions;
};

/** One level's column in an eval's panel. */
type LevelColumn = {
  level: number;
  label: string;
  count: number;
};

type DistributionPanelProps = {
  panel: BriefEvalDistribution;
  levelCountMax: number;
};

type LevelTooltipProps = Pick<
  TooltipContentProps<number, string>,
  "active" | "payload"
>;

type DistributionTableProps = {
  panels: BriefEvalDistribution[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DISTRIBUTION_CHART_CONFIG = {
  count: { label: "Candidates", color: "var(--chart-4)" },
} satisfies ChartConfig;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toLevelColumns(panel: BriefEvalDistribution): LevelColumn[] {
  return EVAL_DISTRIBUTION_LEVEL_BUCKETS.map((bucket, index) => ({
    level: index + 1,
    label: ASSESSMENT_EVAL_LEVEL_LABELS[index] ?? "",
    count: panel.counts[bucket],
  }));
}

// Only the non-zero buckets, in the same words a board pill uses, so a count
// here and a pill on an assessment never disagree.
function toFootnoteParts(panel: BriefEvalDistribution): string[] {
  return [
    ...EVAL_DISTRIBUTION_UNSCORED_BUCKETS.filter(
      (bucket) => panel.counts[bucket] > 0,
    ).map(
      (bucket) =>
        `${panel.counts[bucket]} ${EVAL_DISTRIBUTION_BUCKET_LABELS[bucket].toLowerCase()}`,
    ),
    ...(panel.offCount > 0
      ? [`${panel.offCount} ${EVAL_DISTRIBUTION_OFF_LABEL.toLowerCase()}`]
      : []),
  ];
}

function describePanel(panel: BriefEvalDistribution): string {
  const columns = toLevelColumns(panel);
  const mode = columns.reduce<LevelColumn | null>(
    (best, column) =>
      column.count > 0 && (best === null || column.count > best.count)
        ? column
        : best,
    null,
  );
  return [
    mode === null
      ? `${panel.label}: no levels yet`
      : `${panel.label}: most candidates at level ${mode.level}`,
    ...toFootnoteParts(panel),
  ].join("; ");
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function LevelTooltip({ active, payload }: LevelTooltipProps) {
  const column = payload?.[0]?.payload as LevelColumn | undefined;
  if (active !== true || column === undefined) return null;

  return (
    <div className="bg-background rounded-lg border px-2.5 py-1.5 text-xs shadow-xl">
      Level {column.level} · {column.label} · {pluralize(column.count, "candidate")}
    </div>
  );
}

function DistributionPanel({ panel, levelCountMax }: DistributionPanelProps) {
  const footnote = toFootnoteParts(panel).join(" · ");

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span className="text-sm font-medium">{panel.label}</span>
      <p className="sr-only">{describePanel(panel)}</p>
      <ChartContainer
        config={DISTRIBUTION_CHART_CONFIG}
        className="aspect-auto h-36 w-full"
      >
        <BarChart
          accessibilityLayer
          data={toLevelColumns(panel)}
          margin={{ left: 0, right: 0, top: 4, bottom: 0 }}
        >
          <XAxis
            dataKey="level"
            tickLine={false}
            axisLine={false}
            fontSize={11}
          />
          <YAxis
            hide
            domain={[0, Math.max(1, levelCountMax)]}
            allowDecimals={false}
          />
          <ChartTooltip cursor={false} content={LevelTooltip} />
          <Bar
            dataKey="count"
            fill="var(--color-count)"
            radius={4}
            background={{ fill: "var(--chart-1)", radius: 4 }}
            isAnimationActive={false}
          />
        </BarChart>
      </ChartContainer>
      {footnote.length === 0 ? null : (
        <span className="text-muted-foreground text-xs">{footnote}</span>
      )}
    </div>
  );
}

function DistributionTable({ panels }: DistributionTableProps) {
  const buckets = [
    ...EVAL_DISTRIBUTION_LEVEL_BUCKETS,
    ...EVAL_DISTRIBUTION_UNSCORED_BUCKETS,
  ];

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Eval</TableHead>
          {buckets.map((bucket) => (
            <TableHead key={bucket} className="text-right">
              {EVAL_DISTRIBUTION_BUCKET_LABELS[bucket]}
            </TableHead>
          ))}
          <TableHead className="text-right">{EVAL_DISTRIBUTION_OFF_LABEL}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {panels.map((panel) => (
          <TableRow key={panel.eval}>
            <TableCell className="font-medium">{panel.label}</TableCell>
            {buckets.map((bucket) => (
              <TableCell key={bucket} className="text-right tabular-nums">
                {panel.counts[bucket]}
              </TableCell>
            ))}
            <TableCell className="text-right tabular-nums">{panel.offCount}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Small multiples on one shared y domain, so heights compare across evals;
// nothing is stacked or totalled, and a thin cohort gets a line, not a chart.
/** One level chart per visible eval across the cohort, with a table twin. */
export function BriefEvalDistributions({ distributions }: BriefEvalDistributionsProps) {
  const { collectedCount, panels, levelCountMax } = distributions;
  const caption = `How the cohort scored · ${collectedCount} collected`;

  if (collectedCount < BRIEF_COHORT_MIN_COLLECTED_FOR_CHARTS || panels.length === 0) {
    return (
      <ListBox>
        <p className="text-muted-foreground p-4 text-sm">
          {panels.length === 0 && collectedCount >= BRIEF_COHORT_MIN_COLLECTED_FOR_CHARTS
            ? "No eval is on for the collected assessments in view."
            : `Charts appear once ${BRIEF_COHORT_MIN_COLLECTED_FOR_CHARTS} candidates are collected (${collectedCount} so far).`}
        </p>
      </ListBox>
    );
  }

  return (
    <ListBox>
      <figure className="flex flex-col gap-4 p-4">
        <figcaption className="text-sm font-semibold">{caption}</figcaption>
        <div className="grid gap-6 md:grid-cols-3">
          {panels.map((panel) => (
            <DistributionPanel
              key={panel.eval}
              panel={panel}
              levelCountMax={levelCountMax}
            />
          ))}
        </div>
        <SectionDisclosure label="Show as table">
          <DistributionTable panels={panels} />
        </SectionDisclosure>
      </figure>
    </ListBox>
  );
}
