import { describe, expect, test } from "vitest";
import {
  AiCollaborationDimension,
  CodeQualityDimension,
  ObservedWorkflowDimension,
} from "@/lib/enums/assessment-evals";
import {
  aiCollaborationJudgeOutputSchema,
  type CodeQualityAgentOutput,
  codeQualityAgentOutputSchema,
  observedWorkflowJudgeOutputSchema,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const CITATION = {
  path: "src/queue.ts",
  startLine: 1,
  endLine: 3,
  quote: "export class Queue {",
};

const VALID: CodeQualityAgentOutput = {
  level: 3,
  summary: "A sound queue with thin tests.",
  dimensions: [
    {
      key: CodeQualityDimension.StructureAndDesign,
      level: 4,
      rationale: "Clean.",
      citations: [CITATION],
    },
    {
      key: CodeQualityDimension.Readability,
      level: 3,
      rationale: "Clear.",
      citations: [CITATION],
    },
    {
      key: CodeQualityDimension.ErrorHandling,
      level: 3,
      rationale: "Likely failures.",
      citations: [CITATION],
    },
    {
      key: CodeQualityDimension.Testing,
      level: 2,
      rationale: "One test.",
      citations: [CITATION],
    },
  ],
  strengths: [],
  concerns: [],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("codeQualityAgentOutputSchema", () => {
  test("accepts one line-cited judgement per dimension with the overall level in range", () => {
    expect(codeQualityAgentOutputSchema.safeParse(VALID).success).toBe(true);
  });

  test("rejects a dimension judged twice", () => {
    const [first, second, third] = VALID.dimensions;
    const duplicated = {
      ...VALID,
      dimensions: [first, second, third, { ...second, level: 3 }],
    };
    expect(codeQualityAgentOutputSchema.safeParse(duplicated).success).toBe(
      false,
    );
  });

  test("rejects a missing dimension", () => {
    const missing = { ...VALID, dimensions: VALID.dimensions.slice(1) };
    expect(codeQualityAgentOutputSchema.safeParse(missing).success).toBe(false);
  });

  test("rejects an overall level outside the dimension levels", () => {
    expect(
      codeQualityAgentOutputSchema.safeParse({ ...VALID, level: 5 }).success,
    ).toBe(false);
    expect(
      codeQualityAgentOutputSchema.safeParse({ ...VALID, level: 1 }).success,
    ).toBe(false);
  });

  test("rejects a dimension with no citations", () => {
    const uncited = {
      ...VALID,
      dimensions: VALID.dimensions.map((dimension) => ({
        ...dimension,
        citations: [],
      })),
    };
    expect(codeQualityAgentOutputSchema.safeParse(uncited).success).toBe(false);
  });

  test("leaves an inverted range to the verifier rather than failing the parse", () => {
    const inverted = {
      ...VALID,
      strengths: [
        {
          text: "Tidy.",
          citations: [{ ...CITATION, startLine: 9, endLine: 2 }],
        },
      ],
    };
    expect(codeQualityAgentOutputSchema.safeParse(inverted).success).toBe(true);
  });

  test("rejects a v1 hunk citation", () => {
    const hunkCitation = {
      path: "src/queue.ts",
      hunkHeader: "@@ -0,0 +1,3 @@",
      quote: "export class Queue {",
    };
    const hunkCited = {
      ...VALID,
      dimensions: VALID.dimensions.map((dimension) => ({
        ...dimension,
        citations: [hunkCitation],
      })),
    };
    expect(codeQualityAgentOutputSchema.safeParse(hunkCited).success).toBe(
      false,
    );
  });

  test("holds code review to its own tight limits", () => {
    const concern = { text: "Swallows errors.", citations: [CITATION] };
    const fourConcerns = {
      ...VALID,
      concerns: [concern, concern, concern, concern],
    };
    expect(codeQualityAgentOutputSchema.safeParse(fourConcerns).success).toBe(
      false,
    );
    expect(
      codeQualityAgentOutputSchema.safeParse({
        ...VALID,
        summary: "x".repeat(400),
      }).success,
    ).toBe(false);
  });
});

describe("aiCollaborationJudgeOutputSchema", () => {
  const judged = Object.values(AiCollaborationDimension).map((key) => ({
    key,
    level: 3,
    rationale: "Some evidence.",
    citations: ["E:evt_1"],
  }));
  const answer = {
    level: 3,
    summary: "Steady.",
    dimensions: judged,
    strengths: [],
    concerns: [],
  };

  test("accepts one evidence-key judgement per dimension", () => {
    expect(aiCollaborationJudgeOutputSchema.safeParse(answer).success).toBe(
      true,
    );
  });

  test("rejects a missing dimension", () => {
    const missing = { ...answer, dimensions: judged.slice(1) };
    expect(aiCollaborationJudgeOutputSchema.safeParse(missing).success).toBe(
      false,
    );
  });

  test("keeps the shared limits code review tightened for itself", () => {
    const concern = { text: "Accepted edits unread.", citations: ["E:evt_1"] };
    const roomy = {
      ...answer,
      summary: "x".repeat(800),
      concerns: Array.from({ length: 6 }, () => concern),
    };
    expect(aiCollaborationJudgeOutputSchema.safeParse(roomy).success).toBe(
      true,
    );
  });
});

describe("observedWorkflowJudgeOutputSchema", () => {
  const judged = Object.values(ObservedWorkflowDimension).map((key) => ({
    key,
    level: 3,
    rationale: "Seen on screen.",
    citations: ["O:1.2"],
  }));
  const answer = {
    level: 3,
    summary: "Careful.",
    dimensions: judged,
    strengths: [],
    concerns: [],
  };

  test("accepts one recording-moment judgement per dimension", () => {
    expect(observedWorkflowJudgeOutputSchema.safeParse(answer).success).toBe(
      true,
    );
  });

  test("rejects a missing dimension", () => {
    const missing = { ...answer, dimensions: judged.slice(1) };
    expect(observedWorkflowJudgeOutputSchema.safeParse(missing).success).toBe(
      false,
    );
  });
});
