import { describe, expect, test } from "vitest";
import {
  ReasoningConfidence,
  ReasoningEdgeKind,
  ReasoningEvidenceKind,
  ReasoningStepKind,
} from "@/lib/enums/workbench";
import { mergeReasoningGraphDelta } from "@/lib/helpers/workbench/merge-reasoning-graph-delta";
import type {
  ReasoningGraph,
  ReasoningGraphDelta,
  ReasoningNode,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const priorNode: ReasoningNode = {
  id: "s1n1",
  kind: ReasoningStepKind.Explore,
  title: "read the repo",
  summary: "looked around",
  startedAt: "2026-09-12T10:00:00.000Z",
  endedAt: "2026-09-12T10:05:00.000Z",
  evidence: [{ kind: ReasoningEvidenceKind.Commit, sha: "aaa1111" }],
  confidence: ReasoningConfidence.High,
  worktreeId: null,
  snapshotSequence: 1,
};

const newNode = (
  tempId: string,
  evidenceRefs: string[],
  confidence: ReasoningConfidence = ReasoningConfidence.Medium,
): ReasoningGraphDelta["newNodes"][number] => ({
  tempId,
  kind: ReasoningStepKind.Implement,
  title: "built it",
  summary: "wrote the code",
  evidenceRefs,
  confidence,
  worktreeId: null,
});

const emptyDelta: ReasoningGraphDelta = {
  newNodes: [],
  newEdges: [],
  narrative: "the story so far",
  openThreads: [],
};

const graphOf = (nodes: ReasoningNode[]): ReasoningGraph => ({
  nodes,
  edges: [],
});

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("mergeReasoningGraphDelta", () => {
  test("copies prior nodes through untouched", () => {
    const result = mergeReasoningGraphDelta({
      graph: graphOf([priorNode]),
      delta: emptyDelta,
      sequence: 2,
      evidenceTimes: new Map(),
    });

    expect(result.graph.nodes).toEqual([priorNode]);
    expect(result.addedNodeCount).toBe(0);
  });

  test("mints new node ids as s<sequence>n<k> in delta order", () => {
    const result = mergeReasoningGraphDelta({
      graph: graphOf([priorNode]),
      delta: {
        ...emptyDelta,
        newNodes: [newNode("t1", ["C:bbb2222"]), newNode("t2", ["C:ccc3333"])],
      },
      sequence: 3,
      evidenceTimes: new Map([
        ["C:bbb2222", "2026-09-12T11:00:00.000Z"],
        ["C:ccc3333", "2026-09-12T11:10:00.000Z"],
      ]),
    });

    expect(result.graph.nodes.map((n) => n.id)).toEqual(["s1n1", "s3n1", "s3n2"]);
  });

  test("rewrites tempId edges and drops edges to unknown nodes", () => {
    const result = mergeReasoningGraphDelta({
      graph: graphOf([priorNode]),
      delta: {
        ...emptyDelta,
        newNodes: [newNode("t1", ["C:bbb2222"]), newNode("t2", ["C:ccc3333"])],
        newEdges: [
          { from: "t1", to: "t2", kind: ReasoningEdgeKind.Next, note: null },
          { from: "t1", to: "s9n9", kind: ReasoningEdgeKind.Revises, note: null },
        ],
      },
      sequence: 3,
      evidenceTimes: new Map([
        ["C:bbb2222", "2026-09-12T11:00:00.000Z"],
        ["C:ccc3333", "2026-09-12T11:10:00.000Z"],
      ]),
    });

    expect(result.graph.edges).toEqual([
      { from: "s3n1", to: "s3n2", kind: ReasoningEdgeKind.Next, note: null },
    ]);
  });

  test("derives startedAt and endedAt as the evidence min and max", () => {
    const result = mergeReasoningGraphDelta({
      graph: graphOf([]),
      delta: {
        ...emptyDelta,
        newNodes: [newNode("t1", ["E:e1", "E:e2", "C:c1"])],
      },
      sequence: 2,
      evidenceTimes: new Map([
        ["E:e1", "2026-09-12T12:00:00.000Z"],
        ["E:e2", "2026-09-12T11:30:00.000Z"],
        ["C:c1", "2026-09-12T12:30:00.000Z"],
      ]),
    });

    expect(result.graph.nodes[0]?.startedAt).toBe("2026-09-12T11:30:00.000Z");
    expect(result.graph.nodes[0]?.endedAt).toBe("2026-09-12T12:30:00.000Z");
  });

  test("refuses the lowest-confidence new node when the budget is full", () => {
    const priorNodes = Array.from({ length: 149 }, (_unused, index) => ({
      ...priorNode,
      id: `s1n${index + 1}`,
    }));

    const result = mergeReasoningGraphDelta({
      graph: graphOf(priorNodes),
      delta: {
        ...emptyDelta,
        newNodes: [
          newNode("t_low", ["C:low0000"], ReasoningConfidence.Low),
          newNode("t_high", ["C:high000"], ReasoningConfidence.High),
        ],
      },
      sequence: 2,
      evidenceTimes: new Map([
        ["C:low0000", "2026-09-12T11:00:00.000Z"],
        ["C:high000", "2026-09-12T11:10:00.000Z"],
      ]),
    });

    expect(result.addedNodeCount).toBe(1);
    expect(result.droppedNodeCount).toBe(1);
    expect(result.graph.nodes).toHaveLength(150);
    expect(result.graph.nodes[149]?.confidence).toBe(ReasoningConfidence.High);
  });
});
