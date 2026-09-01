"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { ContributionLevel } from "@/lib/enums/contributions";
import {
  CONTRIBUTION_CELL_STAGGER_MS,
  CONTRIBUTION_LEVEL_CLASS,
  CONTRIBUTION_PULSE_DURATION_MS,
  CONTRIBUTION_PULSE_INTERVAL_MS,
} from "@/lib/constants/contributions";
import { cn } from "@/lib/helpers/common/cn";
import type {
  ContributionDay,
  ContributionGraphData,
  ContributionMonthLabel,
} from "@/lib/types/contributions";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ContributionGraphProps = {
  data: ContributionGraphData;
};

type ContributionGridProps = {
  days: ContributionDay[];
  gridRef: React.RefObject<HTMLDivElement | null>;
};

type ContributionMonthLabelsProps = {
  monthLabels: ContributionMonthLabel[];
};

type ContributionFooterProps = {
  totalContributions: number;
};

type HoveredContributionCell = {
  date: string;
  count: number;
  offsetX: number;
  offsetY: number;
};

type ContributionTooltipProps = {
  hoveredCell: HoveredContributionCell;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LEGEND_LEVELS = [
  ContributionLevel.None,
  ContributionLevel.Low,
  ContributionLevel.Medium,
  ContributionLevel.High,
  ContributionLevel.Highest,
];

// Sunday and Saturday stay unlabelled, matching GitHub.
const WEEKDAY_LABELS = [
  { label: "Mon", gridRow: 2 },
  { label: "Wed", gridRow: 4 },
  { label: "Fri", gridRow: 6 },
];

const TOOLTIP_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ContributionWeekdayLabels() {
  return (
    <div
      aria-hidden
      className="text-muted-foreground grid shrink-0 grid-rows-7 gap-[3px] pt-[15px] text-[9px] leading-[11px]"
    >
      {WEEKDAY_LABELS.map(({ label, gridRow }) => (
        <span key={label} style={{ gridRow }}>
          {label}
        </span>
      ))}
    </div>
  );
}

function ContributionMonthLabels({
  monthLabels,
}: ContributionMonthLabelsProps) {
  return (
    <div
      aria-hidden
      className="text-muted-foreground relative h-[15px] text-[9px]"
    >
      {monthLabels.map(({ weekIndex, label }) => (
        <span
          key={`${label}-${weekIndex}`}
          className="absolute top-0"
          style={{ left: `${weekIndex * 14}px` }}
        >
          {label}
        </span>
      ))}
    </div>
  );
}

const ContributionGrid = memo(function ContributionGrid({
  days,
  gridRef,
}: ContributionGridProps) {
  return (
    <div
      ref={gridRef}
      aria-hidden
      className="grid grid-flow-col grid-rows-7 gap-[3px] [contain:layout_style]"
    >
      {days.map((day) => (
        <div
          key={day.date}
          data-date={day.date}
          data-count={day.count}
          data-level={day.level}
          className={cn(
            "contribution-cell animate-contribution-cell-in rounded-[2px]",
            CONTRIBUTION_LEVEL_CLASS[day.level],
          )}
          style={{
            animationDelay: `${(day.weekIndex * 7 + day.dayOfWeek) * CONTRIBUTION_CELL_STAGGER_MS}ms`,
          }}
        />
      ))}
    </div>
  );
});

function ContributionFooter({ totalContributions }: ContributionFooterProps) {
  return (
    <div className="text-muted-foreground mt-3 flex items-center justify-between text-xs">
      <span className="font-mono">
        {totalContributions.toLocaleString("en-US")} contributions in the last
        year
      </span>
      <span className="flex items-center gap-[3px]">
        Less
        {LEGEND_LEVELS.map((level) => (
          <span
            key={level}
            className={cn(
              "size-[11px] rounded-[2px]",
              CONTRIBUTION_LEVEL_CLASS[level],
            )}
          />
        ))}
        More
      </span>
    </div>
  );
}

function ContributionTooltip({ hoveredCell }: ContributionTooltipProps) {
  return (
    <div
      role="tooltip"
      className="bg-popover text-popover-foreground border-border pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md border px-2 py-1 text-xs whitespace-nowrap shadow-md"
      style={{ left: hoveredCell.offsetX, top: hoveredCell.offsetY }}
    >
      <span className="font-mono">{hoveredCell.count}</span> contribution
      {hoveredCell.count === 1 ? "" : "s"} on{" "}
      {TOOLTIP_DATE_FORMATTER.format(new Date(`${hoveredCell.date}T00:00:00Z`))}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Renders the hero contribution graph with a staggered entrance and idle pulse. */
export function ContributionGraph({ data }: ContributionGraphProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [hoveredCell, setHoveredCell] =
    useState<HoveredContributionCell | null>(null);

  // Pulsing through the DOM keeps all 371 memoized cells from re-rendering.
  useEffect(() => {
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (prefersReducedMotion) return;

    const interval = window.setInterval(() => {
      const cells = gridRef.current?.children;
      if (cells === undefined || cells.length === 0) return;

      const target = cells.item(Math.floor(Math.random() * cells.length));
      if (target === null) return;

      target.classList.add("contribution-cell--pulse");
      window.setTimeout(
        () => target.classList.remove("contribution-cell--pulse"),
        CONTRIBUTION_PULSE_DURATION_MS,
      );
    }, CONTRIBUTION_PULSE_INTERVAL_MS);

    return () => window.clearInterval(interval);
  }, []);

  const handlePointerOver = useCallback((event: React.PointerEvent) => {
    const cell = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-date]",
    );
    const card = cardRef.current;
    if (cell === null || card === null) return;

    const { date, count } = cell.dataset;
    if (date === undefined || count === undefined) return;

    const cellRect = cell.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();

    setHoveredCell({
      date,
      count: Number(count),
      offsetX: cellRect.left - cardRect.left + cellRect.width / 2,
      offsetY: cellRect.top - cardRect.top - 4,
    });
  }, []);

  const handlePointerLeave = useCallback(() => setHoveredCell(null), []);

  return (
    <div
      ref={cardRef}
      role="img"
      aria-label={`${data.totalContributions.toLocaleString("en-US")} contributions in the last year`}
      className="bg-card border-border relative mx-auto w-fit max-w-full rounded-xl border p-5 shadow-sm"
      onPointerOver={handlePointerOver}
      onPointerLeave={handlePointerLeave}
    >
      <div className="flex gap-2 overflow-x-auto">
        <ContributionWeekdayLabels />
        <div className="flex flex-col">
          <ContributionMonthLabels monthLabels={data.monthLabels} />
          <ContributionGrid days={data.days} gridRef={gridRef} />
        </div>
      </div>

      <ContributionFooter totalContributions={data.totalContributions} />

      {hoveredCell !== null && <ContributionTooltip hoveredCell={hoveredCell} />}
    </div>
  );
}
