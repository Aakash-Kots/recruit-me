import { describe, expect, test } from "vitest";
import { CodeDimension } from "@/lib/enums/assessment-evals";
import { CriterionVerdict } from "@/lib/enums/success-criteria";
import { listCitedCodePaths } from "@/lib/helpers/code-review/list-cited-code-paths";
import type { CodeEvalAgentOutput, CodeLineCitation } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function citationAt(path: string): CodeLineCitation {
  return { path, startLine: 1, endLine: 1, quote: "export function run() {" };
}

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const OUTPUT: CodeEvalAgentOutput = {
  level: 3,
  summary: "Solid.",
  dimensions: [
    {
      key: CodeDimension.Readability,
      level: 3,
      rationale: "Fine.",
      citations: [citationAt("src/b.ts")],
    },
  ],
  strengths: [{ text: "Clear.", citations: [citationAt("src/a.ts")] }],
  concerns: [{ text: "Untested.", citations: [citationAt("src/b.ts")] }],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listCitedCodePaths", () => {
  test("lists every distinct path once, sorted", () => {
    expect(listCitedCodePaths(OUTPUT, [])).toEqual(["src/a.ts", "src/b.ts"]);
  });

  test("includes the paths criteria cite", () => {
    expect(
      listCitedCodePaths(OUTPUT, [
        {
          id: "C1",
          verdict: CriterionVerdict.Met,
          rationale: "Done.",
          citations: [citationAt("src/c.ts")],
        },
      ]),
    ).toEqual(["src/a.ts", "src/b.ts", "src/c.ts"]);
  });
});
