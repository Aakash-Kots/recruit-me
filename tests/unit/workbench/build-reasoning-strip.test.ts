import { describe, expect, test } from "vitest";
import {
  ReasoningConfidence,
  ReasoningEdgeKind,
  ReasoningStepFamily,
  ReasoningStepKind,
} from "@/lib/enums/workbench";
import { buildReasoningStrip } from "@/lib/helpers/workbench/build-reasoning-strip";
import type { ReasoningEdge, ReasoningNode } from "@/lib/schemas";
import type { ReasoningGraphView } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildNode(
  id: string,
  kind: ReasoningStepKind,
  startedAt: string,
  endedAt: string,
): ReasoningNode {
  return {
    id,
    kind,
    title: `Step ${id}`,
    summary: "",
    startedAt,
    endedAt,
    evidence: [],
    confidence: ReasoningConfidence.High,
    worktreeId: null,
    snapshotSequence: 1,
  };
}

function buildGraph(
  nodes: ReasoningNode[],
  edges: ReasoningEdge[] = [],
): ReasoningGraphView {
  return {
    nodes,
    edges,
    narrative: "",
    openThreads: [],
    asOf: "2026-09-23T14:00:00Z",
    isFinal: true,
    carriedOverRemainder: false,
    snapshotCount: 1,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildReasoningStrip", () => {
  test("no nodes, or no usable span, gives nothing", () => {
    expect(buildReasoningStrip(buildGraph([]))).toBeNull();
    expect(
      buildReasoningStrip(
        buildGraph([
          buildNode(
            "a",
            ReasoningStepKind.Explore,
            "not a date",
            "2026-09-23T10:00:00Z",
          ),
        ]),
      ),
    ).toBeNull();
    expect(
      buildReasoningStrip(
        buildGraph([
          buildNode(
            "a",
            ReasoningStepKind.Explore,
            "2026-09-23T10:00:00Z",
            "2026-09-23T10:00:00Z",
          ),
        ]),
      ),
    ).toBeNull();
  });

  test("lays steps out in time order and leaves idle gaps blank", () => {
    const strip = buildReasoningStrip(
      buildGraph([
        buildNode(
          "b",
          ReasoningStepKind.Implement,
          "2026-09-23T11:00:00Z",
          "2026-09-23T12:00:00Z",
        ),
        buildNode(
          "a",
          ReasoningStepKind.Explore,
          "2026-09-23T10:00:00Z",
          "2026-09-23T10:30:00Z",
        ),
      ]),
    );
    expect(strip?.totalMs).toBe(2 * 60 * 60 * 1000);
    expect(strip?.segments).toEqual([
      expect.objectContaining({
        nodeId: "a",
        family: ReasoningStepFamily.Understand,
        startFraction: 0,
        widthFraction: 0.25,
      }),
      expect.objectContaining({
        nodeId: "b",
        family: ReasoningStepFamily.Build,
        startFraction: 0.5,
        widthFraction: 0.5,
      }),
    ]);
  });

  test("clips an overlapping step to where the one before ended, and drops one wholly inside", () => {
    const strip = buildReasoningStrip(
      buildGraph([
        buildNode(
          "a",
          ReasoningStepKind.Implement,
          "2026-09-23T10:00:00Z",
          "2026-09-23T11:00:00Z",
        ),
        buildNode(
          "inside",
          ReasoningStepKind.Verify,
          "2026-09-23T10:10:00Z",
          "2026-09-23T10:20:00Z",
        ),
        buildNode(
          "b",
          ReasoningStepKind.Verify,
          "2026-09-23T10:30:00Z",
          "2026-09-23T12:00:00Z",
        ),
      ]),
    );
    expect(strip?.segments.map((segment) => segment.nodeId)).toEqual([
      "a",
      "b",
    ]);
    expect(strip?.segments[1]).toMatchObject({
      startFraction: 0.5,
      widthFraction: 0.5,
      durationMs: 60 * 60 * 1000,
    });
  });

  test("drops a zero-length step from the strip but keeps the span", () => {
    const strip = buildReasoningStrip(
      buildGraph([
        buildNode(
          "a",
          ReasoningStepKind.Plan,
          "2026-09-23T10:00:00Z",
          "2026-09-23T10:00:00Z",
        ),
        buildNode(
          "b",
          ReasoningStepKind.Ship,
          "2026-09-23T10:00:00Z",
          "2026-09-23T11:00:00Z",
        ),
      ]),
    );
    expect(strip?.segments.map((segment) => segment.nodeId)).toEqual(["b"]);
  });

  test("marks pivots from pivot steps and pivot edges once each", () => {
    const strip = buildReasoningStrip(
      buildGraph(
        [
          buildNode(
            "a",
            ReasoningStepKind.Implement,
            "2026-09-23T10:00:00Z",
            "2026-09-23T11:00:00Z",
          ),
          buildNode(
            "p",
            ReasoningStepKind.Pivot,
            "2026-09-23T11:00:00Z",
            "2026-09-23T11:30:00Z",
          ),
          buildNode(
            "c",
            ReasoningStepKind.Implement,
            "2026-09-23T11:30:00Z",
            "2026-09-23T12:00:00Z",
          ),
        ],
        [
          { from: "a", to: "p", kind: ReasoningEdgeKind.Pivot, note: null },
          { from: "p", to: "c", kind: ReasoningEdgeKind.Pivot, note: null },
          { from: "a", to: "c", kind: ReasoningEdgeKind.Next, note: null },
        ],
      ),
    );
    expect(strip?.pivotFractions).toEqual([0.5, 0.75]);
    expect(strip?.segments[1]?.family).toBe(ReasoningStepFamily.Build);
  });

  test("shares count drawn time only, in family order", () => {
    const strip = buildReasoningStrip(
      buildGraph([
        buildNode(
          "a",
          ReasoningStepKind.Verify,
          "2026-09-23T10:00:00Z",
          "2026-09-23T10:30:00Z",
        ),
        buildNode(
          "b",
          ReasoningStepKind.Explore,
          "2026-09-23T11:00:00Z",
          "2026-09-23T12:30:00Z",
        ),
      ]),
    );
    expect(strip?.familyShares).toEqual([
      {
        family: ReasoningStepFamily.Understand,
        durationMs: 90 * 60 * 1000,
        share: 0.75,
      },
      {
        family: ReasoningStepFamily.Check,
        durationMs: 30 * 60 * 1000,
        share: 0.25,
      },
    ]);
  });
});
