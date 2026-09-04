import { describe, expect, test } from "vitest";
import {
  ResumeRevisionSection,
  ResumeSuggestionField,
  ResumeSuggestionSeverity,
} from "@/lib/enums/resume-revision";
import { resolveAnalysisSuggestions } from "@/lib/helpers/resume-revision/resolve-analysis-suggestions";
import type { ResumeAnalysis } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function suggestion(
  overrides: Partial<ResumeAnalysis["suggestions"][number]> = {},
): ResumeAnalysis["suggestions"][number] {
  return {
    section: ResumeRevisionSection.Experience,
    experienceNumber: 1,
    field: ResumeSuggestionField.Description,
    severity: ResumeSuggestionSeverity.High,
    issue: "No outcomes",
    recommendation: "Add a metric",
    suggestedText: null,
    sourceQuote: null,
    ...overrides,
  };
}

function analysis(
  suggestions: ResumeAnalysis["suggestions"],
): ResumeAnalysis {
  return { overallAssessment: "Reads fine", suggestions };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveAnalysisSuggestions", () => {
  test("a 1-based experience number grounds to the row at that position", () => {
    const result = resolveAnalysisSuggestions({
      analysis: analysis([suggestion({ experienceNumber: 2 })]),
      experienceIds: ["a", "b", "c"],
    });
    expect(result.suggestions[0]?.resumeExperienceId).toBe("b");
  });

  // Without a row to anchor to, the edit form could neither show nor apply it,
  // so an experience suggestion citing a number out of range is dropped.
  test("an experience suggestion out of range is dropped", () => {
    const result = resolveAnalysisSuggestions({
      analysis: analysis([suggestion({ experienceNumber: 5 })]),
      experienceIds: ["a", "b"],
    });
    expect(result.suggestions).toHaveLength(0);
  });

  test("a non-experience suggestion keeps a null anchor even with a number", () => {
    const result = resolveAnalysisSuggestions({
      analysis: analysis([
        suggestion({
          section: ResumeRevisionSection.Skills,
          experienceNumber: 9,
        }),
      ]),
      experienceIds: ["a"],
    });
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0]?.resumeExperienceId).toBeNull();
  });

  test("ids are stable across the surviving suggestions", () => {
    const result = resolveAnalysisSuggestions({
      analysis: analysis([
        suggestion({ experienceNumber: 1 }),
        suggestion({ experienceNumber: 2 }),
      ]),
      experienceIds: ["a", "b"],
    });
    expect(result.suggestions.map((item) => item.id)).toEqual([
      "suggestion-0",
      "suggestion-1",
    ]);
  });

  test("the overall assessment is carried through unchanged", () => {
    const result = resolveAnalysisSuggestions({
      analysis: analysis([]),
      experienceIds: [],
    });
    expect(result.overallAssessment).toBe("Reads fine");
  });
});
