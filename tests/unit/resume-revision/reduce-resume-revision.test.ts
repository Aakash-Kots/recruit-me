import { describe, expect, test } from "vitest";
import {
  ResumeBlockKind,
  ResumeRevisionDispatchKind,
  ResumeRevisionPhase,
  ResumeSuggestionSeverity,
} from "@/lib/enums/resume-revision";
import { reduceResumeRevision } from "@/lib/helpers/resume-revision/reduce-resume-revision";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type {
  ResumeRevisionAnalysis,
  ResumeRevisionHeader,
  ResumeRevisionState,
  ResumeRevisionSuggestion,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function draft(overrides: Partial<ResumeRevisionDraft> = {}): ResumeRevisionDraft {
  return {
    summary: null,
    experiences: [
      {
        sourceExperienceId: "exp-1",
        companyName: "Acme",
        title: "Engineer",
        startedOn: "2021-01",
        endedOn: null,
        isCurrent: true,
        description: "Built things",
      },
    ],
    skills: [{ name: "TypeScript" }],
    education: [],
    projects: [],
    certifications: [],
    links: [],
    ...overrides,
  };
}

function header(): ResumeRevisionHeader {
  return {
    name: "Ada Lovelace",
    email: "ada@example.com",
    headline: "Staff Engineer",
    location: "London",
  };
}

function suggestion(
  overrides: Partial<ResumeRevisionSuggestion> = {},
): ResumeRevisionSuggestion {
  return {
    id: "suggestion-0",
    anchor: { kind: ResumeBlockKind.ExperienceDescription, entryIndex: 0 },
    resumeExperienceId: "exp-1",
    severity: ResumeSuggestionSeverity.High,
    issue: "No outcomes",
    recommendation: "Add a metric",
    suggestedText: "Cut latency 40%",
    sourceQuote: null,
    ...overrides,
  };
}

function analysis(): ResumeRevisionAnalysis {
  return { overallAssessment: "Reads fine", suggestions: [suggestion()] };
}

function state(overrides: Partial<ResumeRevisionState> = {}): ResumeRevisionState {
  return {
    phase: ResumeRevisionPhase.Viewing,
    header: header(),
    revisionId: null,
    analysis: null,
    draft: draft(),
    appliedSuggestions: [],
    previewUrl: null,
    appliedResumeId: null,
    errorMessage: null,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("reduceResumeRevision", () => {
  test("StartAnalysis moves Viewing to Analysing and clears the error", () => {
    const next = reduceResumeRevision(
      state({ errorMessage: "old" }),
      { kind: ResumeRevisionDispatchKind.StartAnalysis },
    );
    expect(next.phase).toBe(ResumeRevisionPhase.Analysing);
    expect(next.errorMessage).toBeNull();
  });

  // A rehydrated draft reaches Reviewing with no analysis, so Analyse has to
  // stay reachable from there too.
  test("StartAnalysis runs from Reviewing but never re-enters Analysing", () => {
    const next = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Reviewing }),
      { kind: ResumeRevisionDispatchKind.StartAnalysis },
    );
    expect(next.phase).toBe(ResumeRevisionPhase.Analysing);

    const current = state({ phase: ResumeRevisionPhase.Analysing });
    expect(
      reduceResumeRevision(current, {
        kind: ResumeRevisionDispatchKind.StartAnalysis,
      }),
    ).toBe(current);
  });

  test("AnalysisSucceeded records the revision id and lands on Reviewing", () => {
    const next = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Analysing }),
      {
        kind: ResumeRevisionDispatchKind.AnalysisSucceeded,
        revisionId: "rev-1",
        analysis: analysis(),
      },
    );
    expect(next.phase).toBe(ResumeRevisionPhase.Reviewing);
    expect(next.revisionId).toBe("rev-1");
    expect(next.analysis?.overallAssessment).toBe("Reads fine");
  });

  test("AnalysisFailed returns to Viewing with the message", () => {
    const next = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Analysing }),
      { kind: ResumeRevisionDispatchKind.AnalysisFailed, message: "rate limit" },
    );
    expect(next.phase).toBe(ResumeRevisionPhase.Viewing);
    expect(next.errorMessage).toBe("rate limit");
  });

  test("BeginReview opens the document without an analysis", () => {
    const next = reduceResumeRevision(state(), {
      kind: ResumeRevisionDispatchKind.BeginReview,
    });
    expect(next.phase).toBe(ResumeRevisionPhase.Reviewing);
    expect(next.analysis).toBeNull();
  });

  test("ApplySuggestion writes the replacement and stays on Reviewing", () => {
    const next = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Reviewing }),
      {
        kind: ResumeRevisionDispatchKind.ApplySuggestion,
        suggestion: suggestion(),
      },
    );
    expect(next.phase).toBe(ResumeRevisionPhase.Reviewing);
    expect(next.draft.experiences[0]?.description).toBe("Cut latency 40%");
    expect(next.appliedSuggestions).toEqual([
      {
        suggestionId: "suggestion-0",
        anchor: { kind: ResumeBlockKind.ExperienceDescription, entryIndex: 0 },
        previousText: "Built things",
      },
    ]);
  });

  test("ApplySuggestion for the role block leaves the description untouched", () => {
    const next = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Reviewing }),
      {
        kind: ResumeRevisionDispatchKind.ApplySuggestion,
        suggestion: suggestion({
          anchor: { kind: ResumeBlockKind.ExperienceRole, entryIndex: 0 },
          suggestedText: "Senior Engineer",
        }),
      },
    );
    expect(next.draft.experiences[0]?.title).toBe("Senior Engineer");
    expect(next.draft.experiences[0]?.description).toBe("Built things");
  });

  test("ApplySuggestion is idempotent for an id already applied", () => {
    const applied = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Reviewing }),
      {
        kind: ResumeRevisionDispatchKind.ApplySuggestion,
        suggestion: suggestion(),
      },
    );
    const again = reduceResumeRevision(applied, {
      kind: ResumeRevisionDispatchKind.ApplySuggestion,
      suggestion: suggestion(),
    });
    expect(again).toBe(applied);
  });

  test("ApplySuggestion is ignored outside Reviewing", () => {
    const current = state({ phase: ResumeRevisionPhase.Viewing });
    expect(
      reduceResumeRevision(current, {
        kind: ResumeRevisionDispatchKind.ApplySuggestion,
        suggestion: suggestion(),
      }),
    ).toBe(current);
  });

  test("UndoSuggestion restores the text the block read before", () => {
    const applied = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Reviewing }),
      {
        kind: ResumeRevisionDispatchKind.ApplySuggestion,
        suggestion: suggestion(),
      },
    );
    const undone = reduceResumeRevision(applied, {
      kind: ResumeRevisionDispatchKind.UndoSuggestion,
      suggestionId: "suggestion-0",
    });
    expect(undone.draft.experiences[0]?.description).toBe("Built things");
    expect(undone.appliedSuggestions).toEqual([]);
  });

  test("UndoSuggestion is a no-op for an id that was never applied", () => {
    const current = state({ phase: ResumeRevisionPhase.Reviewing });
    expect(
      reduceResumeRevision(current, {
        kind: ResumeRevisionDispatchKind.UndoSuggestion,
        suggestionId: "suggestion-9",
      }),
    ).toBe(current);
  });

  test("EditBlock writes the reader's own text into the anchored field", () => {
    const next = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Reviewing }),
      {
        kind: ResumeRevisionDispatchKind.EditBlock,
        anchor: { kind: ResumeBlockKind.ExperienceCompany, entryIndex: 0 },
        text: "Globex",
      },
    );
    expect(next.draft.experiences[0]?.companyName).toBe("Globex");
  });

  test("StartPreview clears the stale url and only fires from Reviewing", () => {
    const previewing = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Reviewing, previewUrl: "old-url" }),
      { kind: ResumeRevisionDispatchKind.StartPreview },
    );
    expect(previewing.phase).toBe(ResumeRevisionPhase.Previewing);
    expect(previewing.previewUrl).toBeNull();

    const current = state({ phase: ResumeRevisionPhase.Viewing });
    expect(
      reduceResumeRevision(current, {
        kind: ResumeRevisionDispatchKind.StartPreview,
      }),
    ).toBe(current);
  });

  test("PreviewReady sets the url only while Previewing", () => {
    const ready = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Previewing }),
      { kind: ResumeRevisionDispatchKind.PreviewReady, previewUrl: "signed" },
    );
    expect(ready.previewUrl).toBe("signed");

    const current = state({ phase: ResumeRevisionPhase.Reviewing });
    expect(
      reduceResumeRevision(current, {
        kind: ResumeRevisionDispatchKind.PreviewReady,
        previewUrl: "signed",
      }),
    ).toBe(current);
  });

  test("BackToReview returns to the document and drops the preview", () => {
    const next = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Previewing, previewUrl: "signed" }),
      { kind: ResumeRevisionDispatchKind.BackToReview },
    );
    expect(next.phase).toBe(ResumeRevisionPhase.Reviewing);
    expect(next.previewUrl).toBeNull();
  });

  test("StartApply only advances from Previewing", () => {
    const applying = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Previewing, previewUrl: "signed" }),
      { kind: ResumeRevisionDispatchKind.StartApply },
    );
    expect(applying.phase).toBe(ResumeRevisionPhase.Applying);

    const current = state({ phase: ResumeRevisionPhase.Reviewing });
    expect(
      reduceResumeRevision(current, {
        kind: ResumeRevisionDispatchKind.StartApply,
      }),
    ).toBe(current);
  });

  test("ApplyFailed drops back to Previewing so the approved render can retry", () => {
    const next = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Applying, previewUrl: "signed" }),
      { kind: ResumeRevisionDispatchKind.ApplyFailed, message: "boom" },
    );
    expect(next.phase).toBe(ResumeRevisionPhase.Previewing);
    expect(next.errorMessage).toBe("boom");
  });

  test("ApplySucceeded lands on Applied with the new resume id", () => {
    const next = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Applying }),
      { kind: ResumeRevisionDispatchKind.ApplySucceeded, resumeId: "resume-9" },
    );
    expect(next.phase).toBe(ResumeRevisionPhase.Applied);
    expect(next.appliedResumeId).toBe("resume-9");
  });

  test("DismissError clears the message without moving phase", () => {
    const next = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Reviewing, errorMessage: "oops" }),
      { kind: ResumeRevisionDispatchKind.DismissError },
    );
    expect(next.phase).toBe(ResumeRevisionPhase.Reviewing);
    expect(next.errorMessage).toBeNull();
  });
});
