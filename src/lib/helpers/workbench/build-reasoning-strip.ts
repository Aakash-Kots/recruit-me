import { REASONING_STEP_FAMILY_BY_KIND } from "@/lib/constants/workbench";
import {
  ReasoningEdgeKind,
  ReasoningStepFamily,
  ReasoningStepKind,
} from "@/lib/enums/workbench";
import type {
  ReasoningGraphView,
  ReasoningStrip,
  ReasoningStripSegment,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TimedNode = {
  id: string;
  kind: ReasoningStepKind;
  title: string;
  startMs: number;
  endMs: number;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Parallel worktrees overlap in time, so each step is clipped to start where the
// one before it ended; a step wholly inside another draws nothing. Gaps stay blank.
/** The reasoning graph as one time strip, or null when no step has a usable time span. */
export function buildReasoningStrip(
  reasoning: ReasoningGraphView,
): ReasoningStrip | null {
  const nodes = reasoning.nodes
    .flatMap((node): TimedNode[] => {
      const startMs = Date.parse(node.startedAt);
      const endMs = Date.parse(node.endedAt);
      if (Number.isNaN(startMs) || Number.isNaN(endMs)) return [];
      return [
        {
          id: node.id,
          kind: node.kind,
          title: node.title,
          startMs,
          endMs: Math.max(startMs, endMs),
        },
      ];
    })
    .toSorted((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  const first = nodes[0];
  if (first === undefined) return null;
  const spanStartMs = first.startMs;
  const spanEndMs = Math.max(...nodes.map((node) => node.endMs));
  const totalMs = spanEndMs - spanStartMs;
  if (totalMs <= 0) return null;

  const { segments } = nodes.reduce<{
    cursorMs: number;
    segments: ReasoningStripSegment[];
  }>(
    ({ cursorMs, segments: drawn }, node) => {
      const startMs = Math.max(node.startMs, cursorMs);
      const durationMs = node.endMs - startMs;
      const nextCursorMs = Math.max(cursorMs, node.endMs);
      if (durationMs <= 0) return { cursorMs: nextCursorMs, segments: drawn };
      return {
        cursorMs: nextCursorMs,
        segments: [
          ...drawn,
          {
            nodeId: node.id,
            family: REASONING_STEP_FAMILY_BY_KIND[node.kind],
            title: node.title,
            durationMs,
            startFraction: (startMs - spanStartMs) / totalMs,
            widthFraction: durationMs / totalMs,
          },
        ],
      };
    },
    { cursorMs: spanStartMs, segments: [] },
  );

  const pivotIds = new Set([
    ...nodes
      .filter((node) => node.kind === ReasoningStepKind.Pivot)
      .map((node) => node.id),
    ...reasoning.edges
      .filter((edge) => edge.kind === ReasoningEdgeKind.Pivot)
      .map((edge) => edge.to),
  ]);
  const pivotFractions = nodes
    .filter((node) => pivotIds.has(node.id))
    .map((node) => (node.startMs - spanStartMs) / totalMs);

  const drawnMs = segments.reduce(
    (sum, segment) => sum + segment.durationMs,
    0,
  );
  const familyShares = Object.values(ReasoningStepFamily).flatMap((family) => {
    const durationMs = segments
      .filter((segment) => segment.family === family)
      .reduce((sum, segment) => sum + segment.durationMs, 0);
    return durationMs === 0
      ? []
      : [{ family, durationMs, share: durationMs / drawnMs }];
  });

  return { totalMs, segments, pivotFractions, familyShares };
}
