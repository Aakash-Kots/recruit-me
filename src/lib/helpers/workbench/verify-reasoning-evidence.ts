import { parseReasoningEvidenceKey } from "@/lib/helpers/workbench/to-reasoning-evidence-key";
import type {
  VerifiedReasoningDelta,
  VerifyReasoningEvidenceInput,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A single message or commit — or a prompt, the candidate's own words — grounds a
// node on its own; a raw telemetry event does not, so two are required together.
/** Whether a key is strong enough to ground a node alone. */
function isStrongKey(key: string, promptKeys: Set<string>): boolean {
  return key.startsWith("M:") || key.startsWith("C:") || promptKeys.has(key);
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The one model artifact in the series whose citations can be checked: a ref the
// chunk never showed is a fabrication, dropped before it can reach the graph, and
// a node left with too little evidence is dropped whole.
/** Drop citations the chunk did not show and nodes left under-evidenced. */
export function verifyReasoningEvidence({
  delta,
  refKeys,
  promptKeys,
}: VerifyReasoningEvidenceInput): VerifiedReasoningDelta {
  let droppedRefCount = 0;
  const droppedTempIds = new Set<string>();

  const newNodes = delta.newNodes.flatMap((node) => {
    const keptRefs = node.evidenceRefs.filter((key) => {
      const shown = refKeys.has(key) && parseReasoningEvidenceKey(key) !== null;
      if (!shown) droppedRefCount += 1;
      return shown;
    });

    const strongCount = keptRefs.filter((key) =>
      isStrongKey(key, promptKeys),
    ).length;
    const eventCount = keptRefs.length - strongCount;

    if (strongCount < 1 && eventCount < 2) {
      droppedTempIds.add(node.tempId);
      return [];
    }
    return [{ ...node, evidenceRefs: keptRefs }];
  });

  const newEdges = delta.newEdges.filter(
    (edge) => !droppedTempIds.has(edge.from) && !droppedTempIds.has(edge.to),
  );

  return {
    delta: {
      newNodes,
      newEdges,
      narrative: delta.narrative,
      openThreads: delta.openThreads,
    },
    droppedNodeCount: droppedTempIds.size,
    droppedRefCount,
  };
}
