import { describe, expect, test } from "vitest";
import {
  CodeEvalIssueCategory,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import { CodeChangeOrigin } from "@/lib/enums/capture";
import { EvalIncidentKind, EvalLineAuthor } from "@/lib/enums/eval-incidents";
import { findShippedIssues } from "@/lib/helpers/eval-incidents/find-issue-incidents";
import { evalIncidentEvidenceSchema } from "@/lib/schemas";
import { turn } from "../capture-query/_capture-view-fixtures";
import {
  codeIssue,
  edit,
  linesOf,
  toIncidentInputs,
} from "./_incident-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TURNS = [turn({ id: "t1", start: 0, end: 50 })];

const BUG_LINES = ["bug 1", "bug 2", "bug 3"];

const AGENT_BUG = edit({
  id: "a1",
  before: "",
  after: linesOf("bug", 3),
  second: 10,
  turnId: "t1",
});

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("findShippedIssues", () => {
  test("a traced issue on lines the agent wrote is shipped at the turn that wrote them", async () => {
    const inputs = await toIncidentInputs({
      turns: TURNS,
      edits: [AGENT_BUG],
      issues: [
        codeIssue({ id: "i1", path: "src/queue.ts", headLines: BUG_LINES }),
      ],
    });

    const [incident, ...rest] = findShippedIssues(inputs);

    expect(rest).toEqual([]);
    expect(incident?.kind).toBe(EvalIncidentKind.ShippedIssue);
    expect(incident?.codeIssueId).toBe("i1");
    expect(incident?.codeChangeIds).toEqual(["a1"]);
    expect(incident?.evidence).toMatchObject({
      issueId: "i1",
      turnKey: "E:t1",
      attribution: { author: EvalLineAuthor.Agent, changeKey: "D:a1" },
      revertedLater: false,
    });
    expect(
      evalIncidentEvidenceSchema.safeParse(incident?.evidence).success,
    ).toBe(true);
  });

  test("an agent change mostly removed later is reverted later", async () => {
    const six = linesOf("bug", 6);
    const inputs = await toIncidentInputs({
      turns: TURNS,
      edits: [
        edit({ id: "a1", before: "", after: six, second: 10, turnId: "t1" }),
        edit({
          id: "h1",
          before: six,
          after: linesOf("bug", 3),
          second: 60,
          origin: CodeChangeOrigin.Human,
        }),
      ],
      issues: [
        codeIssue({ id: "i1", path: "src/queue.ts", headLines: BUG_LINES }),
      ],
    });

    expect(findShippedIssues(inputs)[0]?.evidence).toMatchObject({
      revertedLater: true,
    });
  });

  test.each([
    {
      name: "the candidate wrote",
      origin: CodeChangeOrigin.Human,
      severity: CodeEvalIssueSeverity.High,
      category: CodeEvalIssueCategory.Defect,
    },
    {
      name: "an unattributed change wrote",
      origin: CodeChangeOrigin.Unattributed,
      severity: CodeEvalIssueSeverity.High,
      category: CodeEvalIssueCategory.Defect,
    },
    {
      name: "the agent wrote, at low severity",
      origin: CodeChangeOrigin.AgentTool,
      severity: CodeEvalIssueSeverity.Low,
      category: CodeEvalIssueCategory.Defect,
    },
    {
      name: "the agent wrote, about maintainability",
      origin: CodeChangeOrigin.AgentTool,
      severity: CodeEvalIssueSeverity.High,
      category: CodeEvalIssueCategory.Maintainability,
    },
  ])(
    "an issue on lines $name is not shipped",
    async ({ origin, severity, category }) => {
      const inputs = await toIncidentInputs({
        turns: TURNS,
        edits: [
          edit({
            id: "c1",
            before: "",
            after: linesOf("bug", 3),
            second: 10,
            turnId: origin === CodeChangeOrigin.AgentTool ? "t1" : null,
            origin,
          }),
        ],
        issues: [
          codeIssue({
            id: "i1",
            path: "src/queue.ts",
            headLines: BUG_LINES,
            severity,
            category,
          }),
        ],
      });

      expect(findShippedIssues(inputs)).toEqual([]);
    },
  );

  test("no issues are shipped when Code isn't enabled", async () => {
    const inputs = await toIncidentInputs({ turns: TURNS, edits: [AGENT_BUG] });

    expect(findShippedIssues(inputs)).toEqual([]);
  });
});
