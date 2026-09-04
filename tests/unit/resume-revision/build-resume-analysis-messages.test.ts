import { describe, expect, test } from "vitest";
import { MessageRole } from "@/lib/enums/ai";
import { buildResumeAnalysisMessages } from "@/lib/helpers/resume-revision/build-resume-analysis-messages";
import type {
  ResumeAnalysisExperienceInput,
  ResumeAnalysisPromptInput,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function experience(
  overrides: Partial<ResumeAnalysisExperienceInput> = {},
): ResumeAnalysisExperienceInput {
  return {
    companyName: "Acme",
    title: "Engineer",
    startedOn: "2021-06",
    endedOn: "2022-06",
    isCurrent: false,
    description: "Built things",
    ...overrides,
  };
}

function messages(
  overrides: Partial<ResumeAnalysisPromptInput> = {},
) {
  return buildResumeAnalysisMessages({
    experiences: overrides.experiences ?? [experience()],
    skills: overrides.skills ?? ["TypeScript"],
    education: overrides.education ?? [],
    extractedText: overrides.extractedText ?? null,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildResumeAnalysisMessages", () => {
  test("a system rubric precedes the user resume turn", () => {
    const result = messages();
    expect(result[0]?.role).toBe(MessageRole.System);
    expect(result[1]?.role).toBe(MessageRole.User);
  });

  // The number the model cites is 1-based and matches the row at the same index
  // on the caller, which is what lets resolveAnalysisSuggestions ground it back.
  test("experiences are numbered 1-based in order", () => {
    const result = messages({
      experiences: [
        experience({ title: "First" }),
        experience({ title: "Second" }),
      ],
    });
    const content = result[1]?.content;
    const text = typeof content === "string" ? content : "";
    expect(text).toContain('<experience number="1">');
    expect(text).toContain('<experience number="2">');
    expect(text.indexOf("First")).toBeLessThan(text.indexOf("Second"));
  });

  test("empty sections render a placeholder rather than a blank", () => {
    const result = messages({ experiences: [], skills: [], education: [] });
    const content = result[1]?.content ?? "";
    expect(content).toContain("(no experience entries)");
    expect(content).toContain("(no skills listed)");
    expect(content).toContain("(no education listed)");
  });

  test("the raw text layer is appended only when present", () => {
    const withText = messages({ extractedText: "RAW RESUME TEXT" });
    expect(withText[1]?.content).toContain("RAW RESUME TEXT");
    const withoutText = messages({ extractedText: null });
    expect(withoutText[1]?.content).not.toContain("raw text");
  });
});
