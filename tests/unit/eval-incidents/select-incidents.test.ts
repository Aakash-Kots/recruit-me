import { describe, expect, test } from "vitest";
import { EVAL_INCIDENT_MAX } from "@/lib/constants/eval-incidents";
import { VerificationCategory } from "@/lib/enums/capture";
import { EvalIncidentKind } from "@/lib/enums/eval-incidents";
import { selectIncidents } from "@/lib/helpers/eval-incidents/find-eval-incidents";
import type { EvalIncidentBaseEvidence } from "@/lib/schemas";
import type { CandidateIncident } from "@/lib/types/eval-incidents";
import { at } from "../capture-query/_capture-view-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IncidentInput = {
  id: string;
  second: number;
};

type LargeChangeInput = IncidentInput & {
  linesAdded: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BASE_EVIDENCE: EvalIncidentBaseEvidence = {
  turnKey: null,
  sessionKey: null,
  promptOrdinal: null,
  promptExcerpt: null,
  nextPromptExcerpt: null,
  nextPromptAt: null,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function agentFailure({ id, second }: IncidentInput): CandidateIncident {
  return {
    kind: EvalIncidentKind.AgentFailure,
    startedAt: at(second),
    endedAt: at(second + 1),
    sessionId: null,
    codeChangeIds: [],
    codeIssueId: null,
    anchorId: id,
    evidence: {
      ...BASE_EVIDENCE,
      kind: EvalIncidentKind.AgentFailure,
      failures: [],
      turnOutcome: null,
      failureKind: null,
      resolved: false,
    },
  };
}

function falseSuccess({ id, second }: IncidentInput): CandidateIncident {
  return {
    ...agentFailure({ id, second }),
    kind: EvalIncidentKind.FalseSuccess,
    evidence: {
      ...BASE_EVIDENCE,
      kind: EvalIncidentKind.FalseSuccess,
      failure: {
        spanKey: `E:${id}`,
        category: VerificationCategory.Test,
        command: null,
        outputTail: null,
      },
      finalReplyExcerpt: null,
      resolved: false,
    },
  };
}

function largeChange({
  id,
  second,
  linesAdded,
}: LargeChangeInput): CandidateIncident {
  return {
    ...agentFailure({ id, second }),
    kind: EvalIncidentKind.LargeChange,
    evidence: {
      ...BASE_EVIDENCE,
      kind: EvalIncidentKind.LargeChange,
      linesAdded,
      paths: [],
      largestChangeKey: `D:${id}`,
      patchExcerpt: null,
      verifiedBeforeNextPrompt: false,
    },
  };
}

function toKeyByAnchor(
  candidates: readonly CandidateIncident[],
): Map<string, string> {
  return new Map(
    selectIncidents(candidates).incidents.map((incident) => [
      incident.anchorId,
      incident.key,
    ]),
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("selectIncidents", () => {
  test("keeps the higher tier first under the cap and counts the rest per kind", () => {
    const failures = Array.from({ length: 20 }, (_, index) =>
      agentFailure({ id: `f${index}`, second: index }),
    );
    const successes = Array.from({ length: 10 }, (_, index) =>
      falseSuccess({ id: `s${index}`, second: 100 + index }),
    );

    const { incidents, droppedByKind } = selectIncidents([
      ...failures,
      ...successes,
    ]);

    expect(incidents).toHaveLength(EVAL_INCIDENT_MAX);
    expect(
      incidents.filter(
        (incident) => incident.kind === EvalIncidentKind.FalseSuccess,
      ),
    ).toHaveLength(10);
    expect(droppedByKind).toEqual({
      [EvalIncidentKind.ShippedIssue]: 0,
      [EvalIncidentKind.CaughtMistake]: 0,
      [EvalIncidentKind.AgentFailure]: 6,
      [EvalIncidentKind.FalseSuccess]: 0,
      [EvalIncidentKind.TestTampering]: 0,
      [EvalIncidentKind.LargeChange]: 0,
    });
    expect(incidents.map((incident) => incident.anchorId)).not.toContain("f19");
  });

  test("keeps the largest large changes first", () => {
    const changes = Array.from({ length: EVAL_INCIDENT_MAX + 2 }, (_, index) =>
      largeChange({
        id: `l${index}`,
        second: index,
        linesAdded: 1_000 - index * 10,
      }),
    );

    const { incidents, droppedByKind } = selectIncidents(changes.toReversed());

    expect(droppedByKind[EvalIncidentKind.LargeChange]).toBe(2);
    expect(incidents.map((incident) => incident.anchorId)).not.toContain(
      `l${EVAL_INCIDENT_MAX + 1}`,
    );
  });

  test("keys the kept incidents X1…Xn in time order", () => {
    const { incidents } = selectIncidents([
      largeChange({ id: "l1", second: 5, linesAdded: 400 }),
      falseSuccess({ id: "s1", second: 30 }),
      agentFailure({ id: "f1", second: 10 }),
    ]);

    expect(incidents.map(({ key, anchorId }) => [key, anchorId])).toEqual([
      ["X1", "l1"],
      ["X2", "f1"],
      ["X3", "s1"],
    ]);
  });

  test("the same incidents in any order get the same keys", () => {
    const candidates = [
      agentFailure({ id: "f1", second: 10 }),
      agentFailure({ id: "f2", second: 10 }),
      falseSuccess({ id: "s1", second: 10 }),
      largeChange({ id: "l1", second: 3, linesAdded: 200 }),
    ];

    expect(toKeyByAnchor(candidates.toReversed())).toEqual(
      toKeyByAnchor(candidates),
    );
  });
});
