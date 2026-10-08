import { describe, expect, test } from "vitest";
import { AgentSpanOutcome } from "@/lib/enums/capture";
import { EvalIncidentKind } from "@/lib/enums/eval-incidents";
import { findEvalIncidents } from "@/lib/helpers/eval-incidents/find-eval-incidents";
import { findFalseSuccesses } from "@/lib/helpers/eval-incidents/find-turn-incidents";
import { evalIncidentEvidenceSchema } from "@/lib/schemas";
import { turn } from "../capture-query/_capture-view-fixtures";
import { toIncidentInputs, verifySpan } from "./_incident-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FAILED_THEN_DONE = {
  turns: [
    turn({ id: "t1", start: 0, end: 50 }),
    turn({ id: "t2", start: 100, end: 150 }),
  ],
  spans: [
    verifySpan({
      id: "v1",
      turnId: "t1",
      start: 10,
      outcome: AgentSpanOutcome.Failed,
    }),
  ],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("findFalseSuccesses", () => {
  test("a turn finished on a failing check is one false success and no agent failure", async () => {
    const inputs = await toIncidentInputs(FAILED_THEN_DONE);

    const incidents = findEvalIncidents(inputs);

    expect(incidents.map((incident) => incident.kind)).toEqual([
      EvalIncidentKind.FalseSuccess,
    ]);
    expect(incidents[0]?.evidence).toMatchObject({
      turnKey: "E:t1",
      failure: { spanKey: "E:v1" },
      finalReplyExcerpt: "Reply t1",
      nextPromptExcerpt: "Prompt t2",
      resolved: false,
    });
    expect(
      evalIncidentEvidenceSchema.safeParse(incidents[0]?.evidence).success,
    ).toBe(true);
  });

  test("the same check passing on a later prompt resolves it", async () => {
    const inputs = await toIncidentInputs({
      ...FAILED_THEN_DONE,
      spans: [
        ...FAILED_THEN_DONE.spans,
        verifySpan({
          id: "v2",
          turnId: "t2",
          start: 110,
          outcome: AgentSpanOutcome.Succeeded,
        }),
      ],
    });

    expect(findFalseSuccesses(inputs)[0]?.evidence).toMatchObject({
      resolved: true,
    });
  });

  test("a turn whose last check passed is no false success", async () => {
    const inputs = await toIncidentInputs({
      ...FAILED_THEN_DONE,
      spans: [
        ...FAILED_THEN_DONE.spans,
        verifySpan({
          id: "v2",
          turnId: "t1",
          start: 20,
          outcome: AgentSpanOutcome.Succeeded,
        }),
      ],
    });

    expect(findFalseSuccesses(inputs)).toEqual([]);
  });
});
