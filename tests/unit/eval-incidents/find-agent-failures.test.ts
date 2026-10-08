import { describe, expect, test } from "vitest";
import { AgentSpanOutcome, AgentTurnOutcome } from "@/lib/enums/capture";
import { EvalIncidentKind } from "@/lib/enums/eval-incidents";
import { findAgentFailures } from "@/lib/helpers/eval-incidents/find-turn-incidents";
import { evalIncidentEvidenceSchema } from "@/lib/schemas";
import { turn } from "../capture-query/_capture-view-fixtures";
import { toIncidentInputs, verifySpan } from "./_incident-fixtures";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("findAgentFailures", () => {
  test("a failed check the agent later passed is one resolved failure", async () => {
    const inputs = await toIncidentInputs({
      turns: [turn({ id: "t1", start: 0, end: 50 })],
      spans: [
        verifySpan({
          id: "v1",
          turnId: "t1",
          start: 10,
          outcome: AgentSpanOutcome.Failed,
        }),
        verifySpan({
          id: "v2",
          turnId: "t1",
          start: 20,
          outcome: AgentSpanOutcome.Succeeded,
        }),
      ],
    });

    const [incident, ...rest] = findAgentFailures(inputs);

    expect(rest).toEqual([]);
    expect(incident?.kind).toBe(EvalIncidentKind.AgentFailure);
    expect(incident?.anchorId).toBe("v1");
    expect(incident?.evidence).toMatchObject({
      turnKey: "E:t1",
      failures: [
        { spanKey: "E:v1", command: "bun test", outputTail: "1 test failed" },
      ],
      turnOutcome: null,
      resolved: true,
    });
    expect(
      evalIncidentEvidenceSchema.safeParse(incident?.evidence).success,
    ).toBe(true);
  });

  test("a check that only passed run a different way stays unresolved", async () => {
    const inputs = await toIncidentInputs({
      turns: [turn({ id: "t1", start: 0, end: 50 })],
      spans: [
        verifySpan({
          id: "v1",
          turnId: "t1",
          start: 10,
          outcome: AgentSpanOutcome.Failed,
        }),
        verifySpan({
          id: "v2",
          turnId: "t1",
          start: 20,
          outcome: AgentSpanOutcome.Succeeded,
          command: "bun test src/other.test.ts",
        }),
      ],
    });

    expect(findAgentFailures(inputs)[0]?.evidence).toMatchObject({
      resolved: false,
    });
  });

  test("a pass between failures splits them into two runs", async () => {
    const inputs = await toIncidentInputs({
      turns: [turn({ id: "t1", start: 0, end: 50 })],
      spans: [
        verifySpan({
          id: "v1",
          turnId: "t1",
          start: 10,
          outcome: AgentSpanOutcome.Failed,
        }),
        verifySpan({
          id: "v2",
          turnId: "t1",
          start: 11,
          outcome: AgentSpanOutcome.Failed,
        }),
        verifySpan({
          id: "v3",
          turnId: "t1",
          start: 20,
          outcome: AgentSpanOutcome.Succeeded,
        }),
        verifySpan({
          id: "v4",
          turnId: "t1",
          start: 30,
          outcome: AgentSpanOutcome.Failed,
        }),
      ],
    });

    expect(
      findAgentFailures(inputs).map((incident) => incident.anchorId),
    ).toEqual(["v1", "v4"]);
  });

  test("an interrupted turn with no failing check is one unresolved failure", async () => {
    const inputs = await toIncidentInputs({
      turns: [
        turn({
          id: "t1",
          start: 0,
          end: 50,
          outcome: AgentTurnOutcome.Interrupted,
        }),
      ],
    });

    const [incident, ...rest] = findAgentFailures(inputs);

    expect(rest).toEqual([]);
    expect(incident?.anchorId).toBe("t1");
    expect(incident?.evidence).toMatchObject({
      failures: [],
      turnOutcome: AgentTurnOutcome.Interrupted,
      resolved: false,
    });
  });

  test("a failed turn whose last check failed folds into that run", async () => {
    const inputs = await toIncidentInputs({
      turns: [
        turn({ id: "t1", start: 0, end: 50, outcome: AgentTurnOutcome.Failed }),
      ],
      spans: [
        verifySpan({
          id: "v1",
          turnId: "t1",
          start: 10,
          outcome: AgentSpanOutcome.Failed,
        }),
      ],
    });

    const [incident, ...rest] = findAgentFailures(inputs);

    expect(rest).toEqual([]);
    expect(incident?.evidence).toMatchObject({
      turnOutcome: AgentTurnOutcome.Failed,
      failures: [expect.objectContaining({ spanKey: "E:v1" })],
    });
  });
});
