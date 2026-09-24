import { CaretUp } from "@phosphor-icons/react/ssr";
import {
  REASONING_STEP_FAMILY_FILLS,
  REASONING_STEP_FAMILY_LABELS,
} from "@/lib/constants/workbench";
import { cn } from "@/lib/helpers/common/cn";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  ReasoningFamilyShare,
  ReasoningStrip as ReasoningStripData,
  ReasoningStripSegment,
} from "@/lib/types/workbench";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReasoningStripProps = {
  strip: ReasoningStripData;
};

type StripSegmentProps = {
  segment: ReasoningStripSegment;
};

type StripLegendProps = {
  familyShares: ReasoningFamilyShare[];
  hasPivots: boolean;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The hover target is the full row height, wider than the 10px bar it holds, and
// each bar gives up 1px a side so neighbours are split by a 2px surface gap.
function StripSegment({ segment }: StripSegmentProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className="absolute inset-y-0 flex items-center"
          style={{
            left: `${segment.startFraction * 100}%`,
            width: `${segment.widthFraction * 100}%`,
          }}
        >
          <span
            className={cn(
              "mx-px h-2.5 min-w-0.5 flex-1 rounded-[2px]",
              REASONING_STEP_FAMILY_FILLS[segment.family],
            )}
          />
        </span>
      </TooltipTrigger>
      <TooltipContent>
        <span className="font-medium">{segment.title}</span>
        <span className="block font-mono tabular-nums opacity-80">
          {REASONING_STEP_FAMILY_LABELS[segment.family]} ·{" "}
          {formatDurationMs(segment.durationMs)}
        </span>
      </TooltipContent>
    </Tooltip>
  );
}

function StripLegend({ familyShares, hasPivots }: StripLegendProps) {
  return (
    <ul
      aria-hidden
      className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs"
    >
      {familyShares.map((familyShare) => (
        <li key={familyShare.family} className="flex items-center gap-1.5">
          <span
            className={cn(
              "size-2 rounded-[2px]",
              REASONING_STEP_FAMILY_FILLS[familyShare.family],
            )}
          />
          {REASONING_STEP_FAMILY_LABELS[familyShare.family]}
          <span className="text-foreground font-mono tabular-nums">
            {Math.round(familyShare.share * 100)}%
          </span>
        </li>
      ))}
      {hasPivots ? (
        <li className="flex items-center gap-1">
          <CaretUp weight="fill" className="text-foreground size-2.5" />
          Pivot
        </li>
      ) : null}
    </ul>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The drawing is hover-only detail; the sr-only sentence carries the same shares
// and pivot count, so no reading depends on seeing the colours.
/** The reasoning steps laid along the assessment's working time, coloured by what kind of work each was. */
export function ReasoningStrip({ strip }: ReasoningStripProps) {
  const summary = [
    ...strip.familyShares.map(
      (familyShare) =>
        `${REASONING_STEP_FAMILY_LABELS[familyShare.family]} ${Math.round(familyShare.share * 100)}%`,
    ),
    pluralize(strip.pivotFractions.length, "pivot"),
  ].join(", ");

  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="sr-only">
        Time by kind of work over {formatDurationMs(strip.totalMs)}: {summary}.
      </figcaption>
      <div aria-hidden className="relative h-6">
        <span className="bg-border absolute inset-x-0 top-1/2 h-px" />
        {strip.segments.map((segment) => (
          <StripSegment key={segment.nodeId} segment={segment} />
        ))}
      </div>
      {strip.pivotFractions.length === 0 ? null : (
        <div aria-hidden className="relative -mt-2 h-2.5">
          {strip.pivotFractions.map((fraction, index) => (
            <CaretUp
              key={`${fraction}-${index}`}
              weight="fill"
              className="text-foreground absolute size-2.5 -translate-x-1/2"
              style={{ left: `${fraction * 100}%` }}
            />
          ))}
        </div>
      )}
      <div
        aria-hidden
        className="text-muted-foreground flex justify-between font-mono text-xs tabular-nums"
      >
        <span>0</span>
        <span>{formatDurationMs(strip.totalMs)}</span>
      </div>
      <StripLegend
        familyShares={strip.familyShares}
        hasPivots={strip.pivotFractions.length > 0}
      />
    </figure>
  );
}
