import {
  WORKBENCH_REASONING_MAX_NODES,
  WORKBENCH_REASONING_MAX_OPEN_THREADS,
  WORKBENCH_REASONING_NARRATIVE_MAX_CHARS,
} from "@/lib/constants/workbench";
import { ReasoningConfidence } from "@/lib/enums/workbench";
import { parseReasoningEvidenceKey } from "@/lib/helpers/workbench/to-reasoning-evidence-key";
import type { ReasoningEdge, ReasoningNode } from "@/lib/schemas";
import type {
  MergeReasoningGraphDeltaInput,
  MergeReasoningGraphDeltaResult,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Higher keeps its node when the budget is tight, so a Low-confidence guess is
// the first to be refused when a chunk proposes more nodes than the graph can hold.
const CONFIDENCE_RANK: Record<ReasoningConfidence, number> = {
  [ReasoningConfidence.High]: 3,
  [ReasoningConfidence.Medium]: 2,
  [ReasoningConfidence.Low]: 1,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The original indices of the new nodes that fit the budget, highest-confidence first. */
function selectKeptIndices(
  newNodes: MergeReasoningGraphDeltaInput["delta"]["newNodes"],
  available: number,
): Set<number> {
  if (available <= 0) return new Set();
  if (newNodes.length <= available) {
    return new Set(newNodes.map((_node, index) => index));
  }

  const ranked = newNodes
    .map((node, index) => ({ index, confidence: node.confidence }))
    .sort((left, right) => {
      const byConfidence =
        CONFIDENCE_RANK[right.confidence] - CONFIDENCE_RANK[left.confidence];
      return byConfidence !== 0 ? byConfidence : left.index - right.index;
    });

  return new Set(ranked.slice(0, available).map((entry) => entry.index));
}

/** The min and max ISO time across a node's evidence keys, or null when none resolve. */
function deriveSpan(
  evidenceRefs: readonly string[],
  evidenceTimes: Map<string, string>,
): { startedAt: string; endedAt: string } | null {
  const times = evidenceRefs
    .map((key) => evidenceTimes.get(key))
    .filter((time): time is string => time !== undefined)
    .sort((left, right) => Date.parse(left) - Date.parse(right));

  const startedAt = times[0];
  const endedAt = times[times.length - 1];
  if (startedAt === undefined || endedAt === undefined) return null;
  return { startedAt, endedAt };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Prior nodes and edges are copied untouched: a later reading never edits an
// earlier node, it adds one and points a `revises` edge at it, so the graph a
// past snapshot showed is always a subgraph of every snapshot that follows.
/** Merge one verified delta into the running graph, minting ids and deriving spans. */
export function mergeReasoningGraphDelta({
  graph,
  delta,
  sequence,
  evidenceTimes,
}: MergeReasoningGraphDeltaInput): MergeReasoningGraphDeltaResult {
  const available = WORKBENCH_REASONING_MAX_NODES - graph.nodes.length;
  const keptIndices = selectKeptIndices(delta.newNodes, available);

  const tempIdToNewId = new Map<string, string>();
  const newNodes: ReasoningNode[] = [];

  delta.newNodes.forEach((node, index) => {
    if (!keptIndices.has(index)) return;

    const span = deriveSpan(node.evidenceRefs, evidenceTimes);
    if (span === null) return;

    const id = `s${sequence}n${newNodes.length + 1}`;
    tempIdToNewId.set(node.tempId, id);
    newNodes.push({
      id,
      kind: node.kind,
      title: node.title,
      summary: node.summary,
      startedAt: span.startedAt,
      endedAt: span.endedAt,
      evidence: node.evidenceRefs
        .map((key) => parseReasoningEvidenceKey(key))
        .filter((ref): ref is NonNullable<typeof ref> => ref !== null),
      confidence: node.confidence,
      worktreeId: node.worktreeId,
      snapshotSequence: sequence,
    });
  });

  const nodeIds = new Set([
    ...graph.nodes.map((node) => node.id),
    ...newNodes.map((node) => node.id),
  ]);
  const resolveEndpoint = (endpoint: string): string =>
    tempIdToNewId.get(endpoint) ?? endpoint;

  const newEdges: ReasoningEdge[] = delta.newEdges
    .map((edge) => ({
      from: resolveEndpoint(edge.from),
      to: resolveEndpoint(edge.to),
      kind: edge.kind,
      note: edge.note,
    }))
    .filter((edge) => nodeIds.has(edge.from) && nodeIds.has(edge.to));

  const openThreads = delta.openThreads
    .slice(0, WORKBENCH_REASONING_MAX_OPEN_THREADS)
    .map((thread) => {
      const resolved =
        thread.sinceNodeId === null
          ? null
          : resolveEndpoint(thread.sinceNodeId);
      return {
        title: thread.title,
        summary: thread.summary,
        sinceNodeId: resolved !== null && nodeIds.has(resolved) ? resolved : null,
      };
    });

  return {
    graph: {
      nodes: [...graph.nodes, ...newNodes],
      edges: [...graph.edges, ...newEdges],
    },
    narrative: delta.narrative.slice(0, WORKBENCH_REASONING_NARRATIVE_MAX_CHARS),
    openThreads,
    addedNodeCount: newNodes.length,
    droppedNodeCount: delta.newNodes.length - newNodes.length,
  };
}
