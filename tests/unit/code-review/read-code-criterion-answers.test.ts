import { describe, expect, test } from "vitest";
import { CriterionVerdict } from "@/lib/enums/success-criteria";
import { readCodeCriterionAnswers } from "@/lib/helpers/code-review/read-code-criterion-answers";
import type { CodeCriterionAnswer } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const MET: CodeCriterionAnswer = {
  id: "C1",
  verdict: CriterionVerdict.Met,
  rationale: "Throws when full.",
  citations: [
    {
      path: "src/queue.ts",
      startLine: 4,
      endLine: 4,
      quote: "throw new QueueFullError();",
    },
  ],
};

const MISSED: CodeCriterionAnswer = {
  id: "C2",
  verdict: CriterionVerdict.Missed,
  rationale: "No retry path.",
  citations: [],
};

const CRITERION_IDS = ["C1", "C2"];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readCodeCriterionAnswers", () => {
  test("returns the answers in pinned order with nothing missing", () => {
    expect(
      readCodeCriterionAnswers({
        answer: { criteria: [MISSED, MET] },
        criterionIds: CRITERION_IDS,
      }),
    ).toEqual({ answers: [MET, MISSED], issues: [], missingIds: [] });
  });

  test("an answer with no criteria leaves every id missing", () => {
    expect(
      readCodeCriterionAnswers({
        answer: { level: 3 },
        criterionIds: CRITERION_IDS,
      }),
    ).toEqual({ answers: [], issues: [], missingIds: ["C1", "C2"] });
  });

  test("drops a malformed entry, naming where it broke", () => {
    const read = readCodeCriterionAnswers({
      answer: {
        criteria: [
          MET,
          { id: "C2", verdict: "nailed_it", rationale: "x", citations: [] },
        ],
      },
      criterionIds: CRITERION_IDS,
    });
    expect(read.answers).toEqual([MET]);
    expect(read.missingIds).toEqual(["C2"]);
    expect(read.issues).toHaveLength(1);
    expect(read.issues[0]).toMatch(/^criteria\.1\.verdict: /);
  });

  test("never accepts unverified from the reviewer", () => {
    const read = readCodeCriterionAnswers({
      answer: { criteria: [{ ...MET, verdict: CriterionVerdict.Unverified }] },
      criterionIds: CRITERION_IDS,
    });
    expect(read.answers).toEqual([]);
    expect(read.missingIds).toEqual(["C1", "C2"]);
  });

  test("ignores unknown ids and keeps the first of duplicates, flagging both", () => {
    const read = readCodeCriterionAnswers({
      answer: {
        criteria: [
          MET,
          { ...MET, rationale: "Second go." },
          { ...MISSED, id: "C9" },
        ],
      },
      criterionIds: CRITERION_IDS,
    });
    expect(read.answers).toEqual([MET]);
    expect(read.issues).toEqual([
      "criteria: C9 is not a criterion id",
      "criteria: answer C1 once",
    ]);
    expect(read.missingIds).toEqual(["C2"]);
  });

  test.each([null, "text", { criteria: "not a list" }])(
    "reads %j as having no criteria",
    (answer) => {
      expect(
        readCodeCriterionAnswers({ answer, criterionIds: ["C1"] }).missingIds,
      ).toEqual(["C1"]);
    },
  );
});
