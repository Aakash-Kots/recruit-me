import { describe, expect, test } from "vitest";
import { CodeEditStatus } from "@/lib/enums/harness";
import {
  DecisionPointOutcome,
  DecisionPointSource,
} from "@/lib/enums/recording-observations";
import { WorkbenchToolKind } from "@/lib/enums/workbench";
import { buildDecisionPoints } from "@/lib/helpers/recording-observations/build-decision-points";
import { buildRecordingObservationWindows } from "@/lib/helpers/recording-observations/build-recording-observation-windows";
import { selectRecordingObservationWindows } from "@/lib/helpers/recording-observations/select-recording-observation-windows";
import type {
  RecordingObservationAgentSession,
  RecordingObservationCodeEdit,
} from "@/lib/types/recording-observations";
import type { ReasoningSliceEvent } from "@/lib/types/workbench";
import {
  at,
  codeEdit,
  contiguousSegments,
  permissionDenied,
  permissionRequested,
  promptSubmitted,
  segment,
  SESSION_ID,
  toolUsed,
  turnCompleted,
} from "./_recording-observation-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildInput = {
  events: ReasoningSliceEvent[];
  codeEdits?: RecordingObservationCodeEdit[];
  agentSessions?: RecordingObservationAgentSession[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Two five-minute windows: seg_0 over 0–300 s and seg_5 over 300–600 s. */
const WINDOWS = buildRecordingObservationWindows({ segments: contiguousSegments(10) });

const TOP_LEVEL: RecordingObservationAgentSession[] = [
  { id: SESSION_ID, parentAgentSessionId: null },
];

const BASH = { toolName: "Bash", toolKind: WorkbenchToolKind.Bash };

const EDIT = { toolName: "Edit", toolKind: WorkbenchToolKind.FileEdit };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Decision points over the two fixture windows. */
function build({ events, codeEdits = [], agentSessions = TOP_LEVEL }: BuildInput) {
  return buildDecisionPoints({ windows: WINDOWS, events, codeEdits, agentSessions });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildDecisionPoints", () => {
  test("a prompt the tool then ran is answered when the tool started", () => {
    const [point, ...rest] = build({
      events: [
        permissionRequested({ id: "req", seconds: 10, ...BASH }),
        toolUsed({ id: "run", seconds: 25, durationMs: 5_000, ...BASH }),
      ],
    });

    expect(rest).toEqual([]);
    expect(point).toEqual({
      source: DecisionPointSource.Permission,
      key: "D1",
      windowKey: "seg_0",
      agentSessionId: SESSION_ID,
      askedAt: at(10),
      answeredAt: at(20),
      latencyMs: 10_000,
      visibleUntil: at(20),
      truncated: false,
      toolName: "Bash",
      path: null,
      outcome: DecisionPointOutcome.Ran,
    });
  });

  test("pairs only with the same tool in the same session", () => {
    const [point] = build({
      events: [
        permissionRequested({ id: "req", seconds: 10, ...BASH }),
        toolUsed({ id: "other_session", seconds: 12, agentSessionId: "ses_2", ...BASH }),
        toolUsed({
          id: "other_tool",
          seconds: 15,
          toolName: "Read",
          toolKind: WorkbenchToolKind.FileRead,
        }),
        toolUsed({ id: "run", seconds: 30, ...BASH }),
      ],
    });

    expect(point?.answeredAt).toEqual(at(30));
    expect(point?.latencyMs).toBe(20_000);
  });

  test("each tool call answers one prompt", () => {
    const points = build({
      events: [
        permissionRequested({ id: "req_1", seconds: 10, ...BASH }),
        toolUsed({ id: "run_1", seconds: 12, ...BASH }),
        permissionRequested({ id: "req_2", seconds: 20, ...BASH }),
        toolUsed({ id: "run_2", seconds: 26, ...BASH }),
      ],
    });

    expect(points.map((point) => [point.key, point.answeredAt])).toEqual([
      ["D1", at(12)],
      ["D2", at(26)],
    ]);
  });

  test("a denial answers a prompt the tool never ran for", () => {
    const [point] = build({
      events: [
        permissionRequested({ id: "req", seconds: 10, ...BASH }),
        permissionDenied({ id: "deny", seconds: 18, ...BASH }),
      ],
    });

    expect(point).toMatchObject({
      outcome: DecisionPointOutcome.Denied,
      answeredAt: at(18),
      latencyMs: 8_000,
    });
  });

  test("a prompt the turn ended on is unresolved at the turn end", () => {
    const [point] = build({
      events: [
        permissionRequested({ id: "req", seconds: 10, ...BASH }),
        turnCompleted({ id: "end", seconds: 40 }),
        toolUsed({ id: "next_turn", seconds: 60, ...BASH }),
      ],
    });

    expect(point).toMatchObject({
      outcome: DecisionPointOutcome.Unresolved,
      answeredAt: at(40),
      latencyMs: 30_000,
      truncated: false,
    });
  });

  test("a prompt nothing answered runs to the end of its window", () => {
    const [point] = build({
      events: [permissionRequested({ id: "req", seconds: 10, ...BASH })],
    });

    expect(point).toMatchObject({
      outcome: DecisionPointOutcome.Unresolved,
      answeredAt: null,
      latencyMs: null,
      visibleUntil: at(300),
      truncated: true,
    });
  });

  test("the ledger refines a prompted edit the candidate modified", () => {
    const [point] = build({
      events: [
        permissionRequested({ id: "req", seconds: 10, ...EDIT }),
        toolUsed({ id: "run", seconds: 20, path: "src/a.ts", ...EDIT }),
      ],
      codeEdits: [
        codeEdit({
          id: "edit_other_file",
          proposedSeconds: 10,
          status: CodeEditStatus.Rejected,
          path: "src/b.ts",
        }),
        codeEdit({
          id: "edit",
          proposedSeconds: 11,
          resolvedSeconds: 50,
          status: CodeEditStatus.Modified,
          path: "src/a.ts",
        }),
      ],
    });

    expect(point).toMatchObject({
      source: DecisionPointSource.Edit,
      path: "src/a.ts",
      outcome: DecisionPointOutcome.Modified,
      answeredAt: at(20),
    });
  });

  test("the ledger marks a prompted edit that never ran as rejected", () => {
    const [point, ...rest] = build({
      events: [
        permissionRequested({ id: "req", seconds: 10, ...EDIT }),
        turnCompleted({ id: "end", seconds: 30 }),
      ],
      codeEdits: [
        codeEdit({
          id: "edit",
          proposedSeconds: 11,
          resolvedSeconds: 30,
          status: CodeEditStatus.Rejected,
          path: "src/a.ts",
        }),
      ],
    });

    expect(rest).toEqual([]);
    expect(point).toMatchObject({
      source: DecisionPointSource.Edit,
      path: "src/a.ts",
      outcome: DecisionPointOutcome.Rejected,
      answeredAt: at(30),
    });
  });

  test("edits that ran without a prompt surface only as the turn's review", () => {
    const points = build({
      events: [
        promptSubmitted({ id: "p1", seconds: 5 }),
        toolUsed({ id: "e1", seconds: 20, path: "src/a.ts", ...EDIT }),
        toolUsed({
          id: "e2",
          seconds: 25,
          path: "src/b.ts",
          toolName: "Write",
          toolKind: WorkbenchToolKind.FileWrite,
        }),
        toolUsed({ id: "e3", seconds: 28, path: "src/c.ts", isError: true, ...EDIT }),
        turnCompleted({ id: "end", seconds: 40 }),
        promptSubmitted({ id: "p2", seconds: 70 }),
      ],
    });

    expect(points).toEqual([
      {
        source: DecisionPointSource.PostTurnReview,
        key: "D1",
        windowKey: "seg_0",
        agentSessionId: SESSION_ID,
        askedAt: at(40),
        answeredAt: at(70),
        latencyMs: 30_000,
        visibleUntil: at(70),
        truncated: false,
        appliedEditCount: 2,
        paths: ["src/a.ts", "src/b.ts"],
      },
    ]);
  });

  test("a sub-agent's edits count toward the turn that spawned it", () => {
    const points = build({
      events: [
        promptSubmitted({ id: "p1", seconds: 5 }),
        toolUsed({ id: "e1", seconds: 20, path: "src/a.ts", agentSessionId: "sub_1", ...EDIT }),
        turnCompleted({ id: "sub_end", seconds: 35, agentSessionId: "sub_1" }),
        turnCompleted({ id: "end", seconds: 40 }),
      ],
      agentSessions: [...TOP_LEVEL, { id: "sub_1", parentAgentSessionId: SESSION_ID }],
    });

    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({
      source: DecisionPointSource.PostTurnReview,
      agentSessionId: SESSION_ID,
      appliedEditCount: 1,
    });
  });

  test("an answer past the window end is clipped to it but keeps its real latency", () => {
    const [point] = build({
      events: [
        permissionRequested({ id: "req", seconds: 290, ...BASH }),
        toolUsed({ id: "run", seconds: 320, ...BASH }),
      ],
    });

    expect(point).toMatchObject({
      windowKey: "seg_0",
      answeredAt: at(320),
      latencyMs: 30_000,
      visibleUntil: at(300),
      truncated: true,
    });
  });

  test("a prompt asked while nothing was recorded is dropped; one in a seam joins the next window", () => {
    const points = buildDecisionPoints({
      windows: buildRecordingObservationWindows({
        segments: [segment({ id: "a", start: 0 }), segment({ id: "b", start: 120 })],
      }),
      events: [
        permissionRequested({ id: "in_gap", seconds: 90, ...BASH }),
        permissionRequested({ id: "in_seam", seconds: 118, toolName: "Grep", toolKind: WorkbenchToolKind.Search }),
      ],
      codeEdits: [],
      agentSessions: TOP_LEVEL,
    });

    expect(points.map((point) => [point.key, point.windowKey, point.askedAt])).toEqual([
      ["D1", "b", at(118)],
    ]);
  });

  test("keys stay put when the cap drops a window", () => {
    const windows = buildRecordingObservationWindows({ segments: contiguousSegments(30) });
    const decisionPoints = buildDecisionPoints({
      windows,
      events: [
        permissionRequested({ id: "w1", seconds: 10, ...BASH }),
        permissionRequested({ id: "w3", seconds: 610, ...BASH }),
        permissionRequested({ id: "w6", seconds: 1_510, ...BASH }),
      ],
      codeEdits: [],
      agentSessions: TOP_LEVEL,
    });
    const kept = selectRecordingObservationWindows({ windows, decisionPoints, maxWindows: 2 });
    const keptKeys = new Set(kept.windows.map((window) => window.key));

    expect(
      decisionPoints
        .filter((point) => keptKeys.has(point.windowKey))
        .map((point) => [point.key, point.windowKey]),
    ).toEqual([
      ["D1", "seg_0"],
      ["D3", "seg_25"],
    ]);
  });

  test("without permission prompts or edits there are no decision points", () => {
    expect(
      build({
        events: [
          promptSubmitted({ id: "p1", seconds: 5 }),
          toolUsed({ id: "run", seconds: 20, ...BASH }),
          turnCompleted({ id: "end", seconds: 40 }),
        ],
      }),
    ).toEqual([]);
  });
});
