import type {
  DecisionPoint,
  RecordingObservationWindow,
  RecordingObservationWindowSelection,
} from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SelectRecordingObservationWindowsInput = {
  windows: readonly RecordingObservationWindow[];
  decisionPoints: readonly DecisionPoint[];
  maxWindows: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** `count` items spread evenly across a list, each from the middle of its share. */
function pickEvenSpread<TItem>(items: readonly TItem[], count: number): TItem[] {
  if (count >= items.length) return [...items];
  return Array.from({ length: Math.max(0, count) }, (_, index) =>
    Math.floor(((index + 0.5) * items.length) / count),
  ).flatMap((itemIndex) => items[itemIndex] ?? []);
}

// Dropping a window full of approvals would hide exactly what the eval is for, so
// windows holding decision points are kept first and the rest fill evenly after.
/** The windows a run observes under the cap, in order, and how many it dropped. */
export function selectRecordingObservationWindows({
  windows,
  decisionPoints,
  maxWindows,
}: SelectRecordingObservationWindowsInput): RecordingObservationWindowSelection {
  if (windows.length <= maxWindows) {
    return { windows: [...windows], omittedWindowCount: 0 };
  }

  const decisionWindowKeys = new Set(decisionPoints.map((point) => point.windowKey));
  const withDecisions = windows.filter((window) => decisionWindowKeys.has(window.key));
  const withoutDecisions = windows.filter((window) => !decisionWindowKeys.has(window.key));
  const kept = new Set([
    ...pickEvenSpread(withDecisions, maxWindows),
    ...pickEvenSpread(withoutDecisions, maxWindows - withDecisions.length),
  ]);

  return {
    windows: windows.filter((window) => kept.has(window)),
    omittedWindowCount: windows.length - kept.size,
  };
}
