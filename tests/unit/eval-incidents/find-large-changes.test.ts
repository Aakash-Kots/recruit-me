import { describe, expect, test } from "vitest";
import { AgentSpanOutcome } from "@/lib/enums/capture";
import { EvalIncidentKind } from "@/lib/enums/eval-incidents";
import { findLargeChanges } from "@/lib/helpers/eval-incidents/find-change-incidents";
import { evalIncidentEvidenceSchema } from "@/lib/schemas";
import { turn } from "../capture-query/_capture-view-fixtures";
import {
  edit,
  linesOf,
  toIncidentInputs,
  verifySpan,
} from "./_incident-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TURNS = [
  turn({ id: "t1", start: 0, end: 50 }),
  turn({ id: "t2", start: 100, end: 150 }),
];

const LARGE_EDIT = edit({
  id: "a1",
  before: "",
  after: linesOf("line", 400),
  second: 10,
  turnId: "t1",
});

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("findLargeChanges", () => {
  test("a 400-line turn is a large change, unverified with no check after it", async () => {
    const inputs = await toIncidentInputs({
      turns: TURNS,
      edits: [LARGE_EDIT],
    });

    const [incident, ...rest] = findLargeChanges(inputs);

    expect(rest).toEqual([]);
    expect(incident?.kind).toBe(EvalIncidentKind.LargeChange);
    expect(incident?.anchorId).toBe("t1");
    expect(incident?.evidence).toMatchObject({
      linesAdded: 400,
      paths: ["src/queue.ts"],
      largestChangeKey: "D:a1",
      nextPromptExcerpt: "Prompt t2",
      verifiedBeforeNextPrompt: false,
    });
    expect(
      evalIncidentEvidenceSchema.safeParse(incident?.evidence).success,
    ).toBe(true);
  });

  test("a check passed after the turn's last change verifies it", async () => {
    const inputs = await toIncidentInputs({
      turns: TURNS,
      edits: [LARGE_EDIT],
      spans: [
        verifySpan({
          id: "v1",
          turnId: "t1",
          start: 5,
          outcome: AgentSpanOutcome.Succeeded,
        }),
        verifySpan({
          id: "v2",
          turnId: "t1",
          start: 20,
          outcome: AgentSpanOutcome.Succeeded,
        }),
      ],
    });

    expect(findLargeChanges(inputs)[0]?.evidence).toMatchObject({
      verifiedBeforeNextPrompt: true,
    });
  });

  test("a check passed only before the change does not verify it", async () => {
    const inputs = await toIncidentInputs({
      turns: TURNS,
      edits: [LARGE_EDIT],
      spans: [
        verifySpan({
          id: "v1",
          turnId: "t1",
          start: 5,
          outcome: AgentSpanOutcome.Succeeded,
        }),
      ],
    });

    expect(findLargeChanges(inputs)[0]?.evidence).toMatchObject({
      verifiedBeforeNextPrompt: false,
    });
  });

  test("a 7-file turn is a large change however few lines it adds", async () => {
    const edits = Array.from({ length: 7 }, (_, index) =>
      edit({
        id: `a${index + 1}`,
        path: `src/module-${index + 1}.ts`,
        before: "",
        after: linesOf("line", 2),
        second: 10 + index,
        turnId: "t1",
      }),
    );
    const inputs = await toIncidentInputs({ turns: TURNS, edits });

    const [incident] = findLargeChanges(inputs);

    expect(incident?.codeChangeIds).toHaveLength(7);
    expect(incident?.evidence).toMatchObject({
      linesAdded: 14,
      paths: edits.map(({ change }) => change.path),
    });
  });

  test("a turn under both thresholds is not a large change", async () => {
    const inputs = await toIncidentInputs({
      turns: TURNS,
      edits: [
        edit({
          id: "a1",
          before: "",
          after: linesOf("line", 100),
          second: 10,
          turnId: "t1",
        }),
        edit({
          id: "a2",
          path: "src/worker.ts",
          before: "",
          after: linesOf("line", 40),
          second: 11,
          turnId: "t1",
        }),
      ],
    });

    expect(findLargeChanges(inputs)).toEqual([]);
  });
});
