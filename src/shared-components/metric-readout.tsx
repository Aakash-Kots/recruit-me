import { STATUS_TONE_TEXT_CLASSES } from "@/lib/constants/status";
import type { StatusTone } from "@/lib/enums/status";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MetricReadoutProps = {
  label: string;
  value: string;
  detail: string | null;
  /** Colours the value when the number itself is the warning; omitted, it reads neutral. */
  tone?: StatusTone;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Carries no border or padding of its own, so the divided MetricTile strip and
// the glassmorphic card frame the same label, number and context line.
/** One labelled headline number with an optional line of context beneath it. */
export function MetricReadout({
  label,
  value,
  detail,
  tone,
}: MetricReadoutProps) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span
        className={cn(
          "text-xl font-semibold tabular-nums",
          tone === undefined ? null : STATUS_TONE_TEXT_CLASSES[tone],
        )}
      >
        {value}
      </span>
      {detail === null ? null : (
        <span className="text-muted-foreground text-xs">{detail}</span>
      )}
    </div>
  );
}
