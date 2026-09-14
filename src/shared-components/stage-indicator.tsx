import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StageIndicatorProps = {
  stageName: string;
  /**
   * The stage's 1-based ordinal within its own pipeline's stage order.
   * Not the DB `position` column, which is gapped (1000, 2000, …) — callers
   * must compute this from the pipeline's ordered stage list.
   */
  stageIndex: number;
  stageCount: number;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A pip row plus name showing where one stage sits in its pipeline's order. */
export function StageIndicator({
  stageName,
  stageIndex,
  stageCount,
}: StageIndicatorProps) {
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <span className="sr-only">
        Stage {stageIndex} of {stageCount}:{" "}
      </span>
      <span aria-hidden className="inline-flex gap-0.5">
        {Array.from({ length: stageCount }, (_, index) => {
          const ordinal = index + 1;
          return (
            <span
              key={ordinal}
              className={cn(
                "size-1.75 rounded-[2px] border",
                ordinal <= stageIndex
                  ? "bg-primary border-primary"
                  : "bg-muted border-border",
              )}
            />
          );
        })}
      </span>
      <span className="truncate">{stageName}</span>
    </span>
  );
}
