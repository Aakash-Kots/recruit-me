import { describe, expect, test } from "vitest";
import {
  ReasoningConfidence,
  ReasoningEdgeKind,
  ReasoningStepKind,
} from "@/lib/enums/workbench";
import { verifyReasoningEvidence } from "@/lib/helpers/workbench/verify-reasoning-evidence";
import type { ReasoningGraphDelta } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const node = (
  tempId: string,
  evidenceRefs: string[],
): ReasoningGraphDelta["newNodes"][number] => ({
  tempId,
  kind: ReasoningStepKind.Implement,
  title: "did a thing",
  summary: "a summary",
  evidenceRefs,
  confidence: ReasoningConfidence.Medium,
  worktreeId: null,
});

const delta = (
  newNodes: ReasoningGraphDelta["newNodes"],
  newEdges: ReasoningGraphDelta["newEdges"] = [],
): ReasoningGraphDelta => ({
  newNodes,
  newEdges,
  narrative: "the story",
  openThreads: [],
});

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("verifyReasoningEvidence", () => {
  test("drops and counts a ref the chunk never showed", () => {
    const result = verifyReasoningEvidence({
      delta: delta([node("t1", ["C:abc1234", "E:evt_2"])]),
      refKeys: new Set(["C:abc1234"]),
      promptKeys: new Set(),
    });

    expect(result.droppedRefCount).toBe(1);
    expect(result.delta.newNodes[0]?.evidenceRefs).toEqual(["C:abc1234"]);
  });

  test("drops a node grounded on a single non-prompt event", () => {
    const result = verifyReasoningEvidence({
      delta: delta([node("t1", ["E:evt_1"])]),
      refKeys: new Set(["E:evt_1"]),
      promptKeys: new Set(),
    });

    expect(result.droppedNodeCount).toBe(1);
    expect(result.delta.newNodes).toHaveLength(0);
  });

  test("keeps a node grounded on a single commit", () => {
    const result = verifyReasoningEvidence({
      delta: delta([node("t1", ["C:abc1234"])]),
      refKeys: new Set(["C:abc1234"]),
      promptKeys: new Set(),
    });

    expect(result.droppedNodeCount).toBe(0);
    expect(result.delta.newNodes).toHaveLength(1);
  });

  test("keeps a node grounded on a single prompt event", () => {
    const result = verifyReasoningEvidence({
      delta: delta([node("t1", ["E:evt_1"])]),
      refKeys: new Set(["E:evt_1"]),
      promptKeys: new Set(["E:evt_1"]),
    });

    expect(result.delta.newNodes).toHaveLength(1);
  });

  test("keeps a node grounded on two plain events", () => {
    const result = verifyReasoningEvidence({
      delta: delta([node("t1", ["E:evt_1", "E:evt_2"])]),
      refKeys: new Set(["E:evt_1", "E:evt_2"]),
      promptKeys: new Set(),
    });

    expect(result.delta.newNodes).toHaveLength(1);
  });

  test("drops edges that point at a dropped node", () => {
    const result = verifyReasoningEvidence({
      delta: delta(
        [node("t1", ["C:abc1234"]), node("t2", ["E:evt_9"])],
        [{ from: "t1", to: "t2", kind: ReasoningEdgeKind.Next, note: null }],
      ),
      refKeys: new Set(["C:abc1234"]),
      promptKeys: new Set(),
    });

    expect(result.delta.newNodes.map((n) => n.tempId)).toEqual(["t1"]);
    expect(result.delta.newEdges).toHaveLength(0);
  });
});
