import { RecordingObservationItem } from "@/lib/enums/capture";
import type { RecordingObservationRow } from "@/lib/types/capture-annotations";
import type { NormalizedWindowObservation } from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Every window gets a row, even one with no items, so a quiet stretch reads
// apart from one the model never saw.
/** A run's observed windows as rows: each window's own row, then one per item in it. */
export function toObservationRows(
  windows: readonly NormalizedWindowObservation[],
): RecordingObservationRow[] {
  return windows.flatMap((window) => [
    {
      itemKey: window.windowKey,
      subjectKey: null,
      rangeStart: new Date(window.rangeStart),
      rangeEnd: new Date(window.rangeEnd),
      value: {
        item: RecordingObservationItem.Window,
        outcome: window.outcome,
        visibility: window.visibility,
        segmentCount: window.segmentCount,
      },
      quote: null,
    },
    ...window.items.map((item) => ({
      itemKey: item.itemKey,
      subjectKey: item.turnKey,
      rangeStart: new Date(item.rangeStart),
      rangeEnd: new Date(item.rangeEnd),
      value: item.value,
      quote: item.quote,
    })),
  ]);
}
