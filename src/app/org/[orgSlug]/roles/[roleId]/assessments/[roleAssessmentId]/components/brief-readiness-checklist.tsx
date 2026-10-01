import { CheckCircle, Circle } from "@phosphor-icons/react";
import type { BriefReadinessItem } from "@/lib/types/assessments";
import type { SimulationReadinessItem } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefReadinessChecklistProps = {
  items: readonly (BriefReadinessItem | SimulationReadinessItem)[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Mostly advisory, so it reads as a quiet row of ticks rather than a list of
// errors; publishing names any gap it refuses on.
/** What a good brief or scenario has, ticked off for this one. */
export function BriefReadinessChecklist({ items }: BriefReadinessChecklistProps) {
  const metCount = items.filter((item) => item.isMet).length;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
      <span className="text-muted-foreground font-mono">
        {metCount}/{items.length}
      </span>
      <ul className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {items.map((item) => (
          <li
            key={item.check}
            className={
              item.isMet
                ? "text-foreground flex items-center gap-1"
                : "text-muted-foreground flex items-center gap-1"
            }
          >
            {item.isMet ? (
              <CheckCircle aria-hidden weight="fill" className="text-status-green size-3.5" />
            ) : (
              <Circle aria-hidden className="size-3.5" />
            )}
            <span>
              {item.label}
              <span className="sr-only">{item.isMet ? " (done)" : " (missing)"}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
