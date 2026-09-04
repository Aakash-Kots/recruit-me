import { describe, expect, test } from "vitest";
import { MessageRole } from "@/lib/enums/ai";
import { RESUME_BLOCK_SECTIONS } from "@/lib/constants/resume-revision";
import { ResumeBlockKind } from "@/lib/enums/resume-revision";
import { buildResumeAnalysisMessages } from "@/lib/helpers/resume-revision/build-resume-analysis-messages";
import { toResumeBlockId } from "@/lib/helpers/resume-revision/to-resume-block-id";
import type {
  ResumeBlockAnchor,
  ResumeDocumentBlock,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function block(anchor: ResumeBlockAnchor, text: string): ResumeDocumentBlock {
  return {
    id: toResumeBlockId(anchor),
    anchor,
    section: RESUME_BLOCK_SECTIONS[anchor.kind],
    text,
  };
}

function userContent(
  blocks: ResumeDocumentBlock[],
  extractedText: string | null,
): string {
  const [, user] = buildResumeAnalysisMessages({ blocks, extractedText });
  return typeof user?.content === "string" ? user.content : "";
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildResumeAnalysisMessages", () => {
  test("a system rubric precedes the user resume turn", () => {
    const result = buildResumeAnalysisMessages({
      blocks: [block({ kind: ResumeBlockKind.HeaderName, entryIndex: 0 }, "Ada")],
      extractedText: null,
    });
    expect(result[0]?.role).toBe(MessageRole.System);
    expect(result[1]?.role).toBe(MessageRole.User);
  });

  // The id in the prompt is the id the DOM carries, which is what turns a stated
  // block into a position the gutter can draw against.
  test("each block is rendered as an addressable element in order", () => {
    const content = userContent(
      [
        block({ kind: ResumeBlockKind.ExperienceRole, entryIndex: 0 }, "First"),
        block({ kind: ResumeBlockKind.ExperienceRole, entryIndex: 1 }, "Second"),
      ],
      null,
    );
    expect(content).toContain('<block id="experience-role#1">First</block>');
    expect(content).toContain('<block id="experience-role#2">Second</block>');
    expect(content.indexOf("First")).toBeLessThan(content.indexOf("Second"));
  });

  test("a resume with no blocks says so rather than sending a blank", () => {
    expect(userContent([], null)).toContain("(this resume has no content yet)");
  });

  test("the raw text layer is appended only when present", () => {
    const blocks = [
      block({ kind: ResumeBlockKind.SkillsList, entryIndex: 0 }, "TypeScript"),
    ];
    expect(userContent(blocks, "RAW RESUME TEXT")).toContain("RAW RESUME TEXT");
    expect(userContent(blocks, null)).not.toContain("raw text");
  });
});
