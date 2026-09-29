import type { CopilotTurnView } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether two row lists hold the very same rows in the same order. */
function haveSameRows<Row>(a: readonly Row[], b: readonly Row[]): boolean {
  return a.length === b.length && a.every((row, index) => row === b[index]);
}

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// Grouping rebuilds every turn object on each frame, but the reducer keeps each
// untouched row's reference, so comparing rows by identity finds the one live turn.
/** Whether two groupings of a turn hold the same rows, so it need not re-render. */
export function areCopilotTurnsEqual(
  previous: CopilotTurnView,
  next: CopilotTurnView,
): boolean {
  return (
    previous.user === next.user &&
    previous.status === next.status &&
    previous.durationMs === next.durationMs &&
    haveSameRows(previous.steps, next.steps) &&
    haveSameRows(previous.actions, next.actions) &&
    haveSameRows(previous.segments, next.segments)
  );
}
