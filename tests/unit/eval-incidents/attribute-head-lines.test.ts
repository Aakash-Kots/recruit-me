import { describe, expect, test } from "vitest";
import { CodeChangeOrigin } from "@/lib/enums/capture";
import { EvalLineAuthor } from "@/lib/enums/eval-incidents";
import { attributeHeadLines } from "@/lib/helpers/eval-incidents/head-line-walk";
import type { StoredCodeIssueCitation } from "@/lib/schemas";
import type { IssueLineAttribution } from "@/lib/types/eval-incidents";
import {
  edit,
  type EditFixture,
  linesOf,
  toIncidentInputs,
} from "./_incident-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AttributeInput = {
  edits: EditFixture[];
  headLines: string[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function attribute({
  edits,
  headLines,
}: AttributeInput): Promise<IssueLineAttribution> {
  const { walk } = await toIncidentInputs({ edits });
  const citation: StoredCodeIssueCitation = {
    path: "src/queue.ts",
    startLine: 1,
    endLine: headLines.length,
    quote: headLines.join("\n"),
    headLines,
  };
  return attributeHeadLines({ walk, citations: [citation] });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("attributeHeadLines", () => {
  test("lines the agent added are the agent's, at the change that added them", async () => {
    const { attribution, majorityChange } = await attribute({
      edits: [
        edit({
          id: "a1",
          before: "",
          after: linesOf("agent", 3),
          second: 10,
          turnId: "t1",
        }),
      ],
      headLines: ["agent 1", "agent 2", "agent 3"],
    });

    expect(attribution.author).toBe(EvalLineAuthor.Agent);
    expect(attribution.lineCounts[EvalLineAuthor.Agent]).toBe(3);
    expect(attribution.changeKey).toBe("D:a1");
    expect(attribution.turnKey).toBe("E:t1");
    expect(attribution.hasUnknownLines).toBe(false);
    expect(majorityChange?.id).toBe("a1");
  });

  test("lines the candidate typed are the candidate's", async () => {
    const { attribution } = await attribute({
      edits: [
        edit({
          id: "h1",
          before: "",
          after: linesOf("human", 3),
          second: 10,
          origin: CodeChangeOrigin.Human,
        }),
      ],
      headLines: ["human 1", "human 2"],
    });

    expect(attribution.author).toBe(EvalLineAuthor.Candidate);
    expect(attribution.turnKey).toBeNull();
  });

  test("an even split between agent and candidate is mixed", async () => {
    const { attribution, majorityChange } = await attribute({
      edits: [
        edit({
          id: "a1",
          before: "",
          after: linesOf("agent", 2),
          second: 10,
          turnId: "t1",
        }),
        edit({
          id: "h1",
          before: linesOf("agent", 2),
          after: `${linesOf("agent", 2)}${linesOf("human", 2)}`,
          second: 20,
          origin: CodeChangeOrigin.Human,
        }),
      ],
      headLines: ["agent 1", "agent 2", "human 1", "human 2"],
    });

    expect(attribution.author).toBe(EvalLineAuthor.Mixed);
    expect(attribution.lineCounts).toMatchObject({
      [EvalLineAuthor.Agent]: 2,
      [EvalLineAuthor.Candidate]: 2,
    });
    expect(majorityChange?.id).toBe("a1");
  });

  test("lines that were in the file before the session are the starter's", async () => {
    const starter = linesOf("starter", 30);
    const { attribution, majorityChange } = await attribute({
      edits: [
        edit({
          id: "a1",
          before: starter,
          after: `${starter}${linesOf("bug", 3)}`,
          second: 10,
          turnId: "t1",
        }),
      ],
      headLines: ["starter 1", "starter 2"],
    });

    expect(attribution.author).toBe(EvalLineAuthor.Starter);
    expect(attribution.changeKey).toBeNull();
    expect(majorityChange).toBeNull();
  });

  test("a 3-line agent bug inside a 30-line starter block is the agent's", async () => {
    const starter = linesOf("starter", 30);
    const { attribution } = await attribute({
      edits: [
        edit({
          id: "a1",
          before: starter,
          after: `${starter}${linesOf("bug", 3)}`,
          second: 10,
          turnId: "t1",
        }),
      ],
      headLines: [...starter.trimEnd().split("\n"), "bug 1", "bug 2", "bug 3"],
    });

    expect(attribution.author).toBe(EvalLineAuthor.Agent);
    expect(attribution.lineCounts).toMatchObject({
      [EvalLineAuthor.Agent]: 3,
      [EvalLineAuthor.Starter]: 30,
    });
  });

  test.each([CodeChangeOrigin.Unattributed, CodeChangeOrigin.Untracked])(
    "lines a %s change added are unknown, never the candidate's",
    async (origin) => {
      const { attribution } = await attribute({
        edits: [
          edit({
            id: "u1",
            before: "",
            after: linesOf("ghost", 3),
            second: 10,
            origin,
          }),
        ],
        headLines: ["ghost 1", "ghost 2", "ghost 3"],
      });

      expect(attribution.author).toBe(EvalLineAuthor.Unknown);
      expect(attribution.hasUnknownLines).toBe(true);
    },
  );

  test("a truncated patch's lines are unknown", async () => {
    const { attribution } = await attribute({
      edits: [
        edit({
          id: "a1",
          before: "",
          after: linesOf("agent", 3),
          second: 10,
          turnId: "t1",
          patchTruncated: true,
        }),
      ],
      headLines: ["agent 1", "agent 2", "agent 3"],
    });

    expect(attribution.author).toBe(EvalLineAuthor.Unknown);
    expect(attribution.lineCounts[EvalLineAuthor.Unknown]).toBe(3);
  });

  test("identical lines claim the pool in the order they were added", async () => {
    const agentText = "open\nreturn null;\n";
    const edits = [
      edit({
        id: "a1",
        before: "",
        after: agentText,
        second: 10,
        turnId: "t1",
      }),
      edit({
        id: "h1",
        before: agentText,
        after: `${agentText}close\nreturn null;\n`,
        second: 20,
        origin: CodeChangeOrigin.Human,
      }),
    ];

    const once = await attribute({ edits, headLines: ["return null;"] });
    const twice = await attribute({
      edits,
      headLines: ["return null;", "return null;"],
    });

    expect(once.attribution.author).toBe(EvalLineAuthor.Agent);
    expect(twice.attribution.lineCounts).toMatchObject({
      [EvalLineAuthor.Agent]: 1,
      [EvalLineAuthor.Candidate]: 1,
    });
  });

  test("an agent line the candidate rewrote is the candidate's, and the walk names the remover", async () => {
    const edits = [
      edit({
        id: "a1",
        before: "",
        after: "const limit = 1;\nconst name = 'q';\n",
        second: 10,
        turnId: "t1",
      }),
      edit({
        id: "h1",
        before: "const limit = 1;\nconst name = 'q';\n",
        after: "const limit = 10;\nconst name = 'q';\n",
        second: 20,
        origin: CodeChangeOrigin.Human,
      }),
    ];

    const { attribution } = await attribute({
      edits,
      headLines: ["const limit = 10;"],
    });
    const { walk } = await toIncidentInputs({ edits });

    expect(attribution.author).toBe(EvalLineAuthor.Candidate);
    expect(walk.consumptions).toEqual([
      expect.objectContaining({ changeId: "a1", count: 1, isRewrite: true }),
    ]);
    expect(walk.consumptions[0]?.removedBy.id).toBe("h1");
  });
});
