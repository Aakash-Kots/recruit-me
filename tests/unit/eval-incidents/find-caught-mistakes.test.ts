import { describe, expect, test } from "vitest";
import { CodeChangeOrigin, CodeChangeStatus } from "@/lib/enums/capture";
import {
  CaughtMistakeSignal,
  EvalIncidentKind,
} from "@/lib/enums/eval-incidents";
import { findCaughtMistakes } from "@/lib/helpers/eval-incidents/find-change-incidents";
import { evalIncidentEvidenceSchema } from "@/lib/schemas";
import { turn } from "../capture-query/_capture-view-fixtures";
import {
  edit,
  linesOf,
  permissionDenial,
  toIncidentInputs,
} from "./_incident-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TURNS = [
  turn({ id: "t1", start: 0, end: 50 }),
  turn({ id: "t2", start: 100, end: 150 }),
];

const AGENT_LINES = linesOf("agent", 4);

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("findCaughtMistakes", () => {
  test("a rejected edit is caught at the prompt, with the reason the candidate gave", async () => {
    const inputs = await toIncidentInputs({
      turns: TURNS,
      spans: [
        permissionDenial({
          id: "p1",
          turnId: "t1",
          path: "src/queue.ts",
          start: 9,
          deniedReason: "Use the existing retry helper",
        }),
      ],
      edits: [
        edit({
          id: "r1",
          before: "",
          after: AGENT_LINES,
          second: 10,
          turnId: "t1",
          status: CodeChangeStatus.Rejected,
        }),
      ],
    });

    const [incident, ...rest] = findCaughtMistakes(inputs);

    expect(rest).toEqual([]);
    expect(incident?.kind).toBe(EvalIncidentKind.CaughtMistake);
    expect(incident?.codeChangeIds).toEqual(["r1"]);
    expect(incident?.evidence).toMatchObject({
      signal: CaughtMistakeSignal.Rejected,
      changeKey: "D:r1",
      turnKey: "E:t1",
      nextPromptExcerpt: "Prompt t2",
      deniedReason: "Use the existing retry helper",
      removedLineCount: null,
    });
    expect(incident?.evidence).toHaveProperty(
      "proposedPatchExcerpt",
      expect.stringContaining("+agent 1"),
    );
    expect(
      evalIncidentEvidenceSchema.safeParse(incident?.evidence).success,
    ).toBe(true);
  });

  test("a modified edit sets what the agent proposed beside what landed", async () => {
    const inputs = await toIncidentInputs({
      turns: TURNS,
      edits: [
        edit({
          id: "m1",
          before: "",
          after: linesOf("kept", 2),
          proposedAfter: AGENT_LINES,
          second: 10,
          turnId: "t1",
          status: CodeChangeStatus.Modified,
        }),
      ],
    });

    const [incident] = findCaughtMistakes(inputs);

    expect(incident?.evidence).toMatchObject({
      signal: CaughtMistakeSignal.Modified,
      proposedPatchExcerpt: expect.stringContaining("+agent 1"),
      correctivePatchExcerpt: expect.stringContaining("+kept 1"),
      deniedReason: null,
    });
  });

  test("agent lines the candidate deleted by hand are reverted", async () => {
    const inputs = await toIncidentInputs({
      turns: TURNS,
      edits: [
        edit({
          id: "a1",
          before: "",
          after: AGENT_LINES,
          second: 10,
          turnId: "t1",
        }),
        edit({
          id: "h1",
          before: AGENT_LINES,
          after: "",
          second: 60,
          origin: CodeChangeOrigin.Human,
        }),
      ],
    });

    const [incident, ...rest] = findCaughtMistakes(inputs);

    expect(rest).toEqual([]);
    expect(incident?.codeChangeIds).toEqual(["a1", "h1"]);
    expect(incident?.evidence).toMatchObject({
      signal: CaughtMistakeSignal.Reverted,
      correctiveChangeKey: "D:h1",
      removedLineCount: 4,
    });
  });

  test("agent lines rewritten after a corrective re-prompt are rewritten", async () => {
    const inputs = await toIncidentInputs({
      turns: TURNS,
      edits: [
        edit({
          id: "a1",
          before: "",
          after: AGENT_LINES,
          second: 10,
          turnId: "t1",
        }),
        edit({
          id: "a2",
          before: AGENT_LINES,
          after: linesOf("fixed", 4),
          second: 110,
          turnId: "t2",
        }),
      ],
    });

    const [incident, ...rest] = findCaughtMistakes(inputs);

    expect(rest).toEqual([]);
    expect(incident?.anchorId).toBe("a1");
    expect(incident?.evidence).toMatchObject({
      signal: CaughtMistakeSignal.Rewritten,
      correctiveChangeKey: "D:a2",
      removedLineCount: 4,
    });
  });

  test("the agent rewriting its own lines within one prompt is not a catch", async () => {
    const inputs = await toIncidentInputs({
      turns: TURNS,
      edits: [
        edit({
          id: "a1",
          before: "",
          after: AGENT_LINES,
          second: 10,
          turnId: "t1",
        }),
        edit({
          id: "a2",
          before: AGENT_LINES,
          after: linesOf("fixed", 4),
          second: 20,
          turnId: "t1",
        }),
      ],
    });

    expect(findCaughtMistakes(inputs)).toEqual([]);
  });

  test("a removal too small or too late is not a catch", async () => {
    const twoLines = linesOf("agent", 2);
    const inputs = await toIncidentInputs({
      turns: TURNS,
      edits: [
        edit({
          id: "a1",
          before: "",
          after: twoLines,
          second: 10,
          turnId: "t1",
        }),
        edit({
          id: "h1",
          before: twoLines,
          after: "",
          second: 60,
          origin: CodeChangeOrigin.Human,
        }),
        edit({
          id: "a2",
          path: "src/worker.ts",
          before: "",
          after: AGENT_LINES,
          second: 20,
          turnId: "t1",
        }),
        edit({
          id: "h2",
          path: "src/worker.ts",
          before: AGENT_LINES,
          after: "",
          second: 20 + 21 * 60,
          origin: CodeChangeOrigin.Human,
        }),
      ],
    });

    expect(findCaughtMistakes(inputs)).toEqual([]);
  });
});
