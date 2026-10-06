import type { StatusTone } from "@/lib/enums/status";
import { MetricReadout } from "@/shared-components/metric-readout";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MetricTileProps = {
  label: string;
  value: string;
  detail: string | null;
  /** Colours the value when the number itself is the warning; omitted, it reads neutral. */
  tone?: StatusTone;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Shared by the code-shape tiles and the Working with AI panel so both read identically;
// nothing here is clickable, since these report rather than navigate.
/** One divided cell of a MetricTileGrid, holding a single labelled metric. */
export function MetricTile(props: MetricTileProps) {
  return (
    <div className="border-border border-r border-b px-3.5 py-3">
      <MetricReadout {...props} />
    </div>
  );
}
