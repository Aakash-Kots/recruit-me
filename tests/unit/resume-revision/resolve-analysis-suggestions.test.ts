import { describe, expect, test } from "vitest";
import {
  ResumeBlockKind,
  ResumeSuggestionSeverity,
} from "@/lib/enums/resume-revision";
import { resolveAnalysisSuggestions } from "@/lib/helpers/resume-revision/resolve-analysis-suggestions";
import type { ResumeAnalysis } from "@/lib/schemas";
import type { ResumeSectionEntryCounts } from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function suggestion(
  overrides: Partial<ResumeAnalysis["suggestions"][number]> = {},
): ResumeAnalysis["suggestions"][number] {
  return {
    blockKind: ResumeBlockKind.ExperienceDescription,
    entryNumber: 1,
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

function counts(
  overrides: Partial<ResumeSectionEntryCounts> = {},
): ResumeSectionEntryCounts {
  return {
    education: 0,
    projects: 0,
    certifications: 0,
    links: 0,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveAnalysisSuggestions", () => {
  test("a 1-based entry number grounds to the row at that position", () => {
    const result = resolveAnalysisSuggestions({
      analysis: analysis([suggestion({ entryNumber: 2 })]),
      experienceIds: ["a", "b", "c"],
      entryCounts: counts(),
    });
    expect(result.suggestions[0]?.resumeExperienceId).toBe("b");
    expect(result.suggestions[0]?.anchor).toEqual({
      kind: ResumeBlockKind.ExperienceDescription,
      entryIndex: 1,
    });
  });

  // Without a row to anchor to there is nowhere to draw the comment, so an
  // experience suggestion citing a number out of range is dropped.
  test("an experience suggestion out of range is dropped", () => {
    const result = resolveAnalysisSuggestions({
      analysis: analysis([suggestion({ entryNumber: 5 })]),
      experienceIds: ["a", "b"],
      entryCounts: counts(),
    });
    expect(result.suggestions).toHaveLength(0);
  });

  test("an education suggestion beyond the draft's entries is dropped", () => {
    const result = resolveAnalysisSuggestions({
      analysis: analysis([
        suggestion({
          blockKind: ResumeBlockKind.EducationInstitution,
          entryNumber: 3,
        }),
      ]),
      experienceIds: [],
      entryCounts: counts({ education: 1 }),
    });
    expect(result.suggestions).toHaveLength(0);
  });

  test("a project suggestion beyond the draft's entries is dropped", () => {
    const result = resolveAnalysisSuggestions({
      analysis: analysis([
        suggestion({
          blockKind: ResumeBlockKind.ProjectDescription,
          entryNumber: 2,
        }),
      ]),
      experienceIds: [],
      entryCounts: counts({ projects: 1 }),
    });
    expect(result.suggestions).toHaveLength(0);
  });

  test("a non-indexed block ignores the number and anchors at entry zero", () => {
    const result = resolveAnalysisSuggestions({
      analysis: analysis([
        suggestion({ blockKind: ResumeBlockKind.SkillsList, entryNumber: 9 }),
      ]),
      experienceIds: ["a"],
      entryCounts: counts(),
    });
    expect(result.suggestions[0]?.anchor).toEqual({
      kind: ResumeBlockKind.SkillsList,
      entryIndex: 0,
    });
    expect(result.suggestions[0]?.resumeExperienceId).toBeNull();
  });

  test("a null block kind survives as a whole-resume suggestion", () => {
    const result = resolveAnalysisSuggestions({
      analysis: analysis([suggestion({ blockKind: null, entryNumber: null })]),
      experienceIds: ["a"],
      entryCounts: counts(),
    });
    expect(result.suggestions[0]?.anchor).toBeNull();
    expect(result.suggestions[0]?.resumeExperienceId).toBeNull();
  });

  test("ids are stable across the surviving suggestions", () => {
    const result = resolveAnalysisSuggestions({
      analysis: analysis([
        suggestion({ entryNumber: 1 }),
        suggestion({ entryNumber: 2 }),
      ]),
      experienceIds: ["a", "b"],
      entryCounts: counts(),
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
      entryCounts: counts(),
    });
    expect(result.overallAssessment).toBe("Reads fine");
  });
});
