import { describe, expect, test } from "vitest";
import {
  ResumeRevisionDispatchKind,
  ResumeRevisionPhase,
  ResumeRevisionSection,
  ResumeSuggestionField,
  ResumeSuggestionSeverity,
} from "@/lib/enums/resume-revision";
import { reduceResumeRevision } from "@/lib/helpers/resume-revision/reduce-resume-revision";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type {
  ResumeRevisionAnalysis,
  ResumeRevisionState,
  ResumeRevisionSuggestion,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function draft(overrides: Partial<ResumeRevisionDraft> = {}): ResumeRevisionDraft {
  return {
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
    ...overrides,
  };
}

function suggestion(
  overrides: Partial<ResumeRevisionSuggestion> = {},
): ResumeRevisionSuggestion {
  return {
    id: "suggestion-0",
    section: ResumeRevisionSection.Experience,
    resumeExperienceId: "exp-1",
    field: ResumeSuggestionField.Description,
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
    revisionId: null,
    analysis: null,
    draft: draft(),
    appliedSuggestionIds: [],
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

  // The overlay only shows from Viewing; a stray StartAnalysis mid-flow is a no-op.
  test("StartAnalysis is ignored when not Viewing", () => {
    const current = state({ phase: ResumeRevisionPhase.Editing });
    const next = reduceResumeRevision(current, {
      kind: ResumeRevisionDispatchKind.StartAnalysis,
    });
    expect(next).toBe(current);
  });

  test("AnalysisSucceeded records the revision id and lands on Suggested", () => {
    const next = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Analysing }),
      {
        kind: ResumeRevisionDispatchKind.AnalysisSucceeded,
        revisionId: "rev-1",
        analysis: analysis(),
      },
    );
    expect(next.phase).toBe(ResumeRevisionPhase.Suggested);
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

  test("ReviewSuggestions returns to Suggested when an analysis exists", () => {
    const next = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Editing, analysis: analysis() }),
      { kind: ResumeRevisionDispatchKind.ReviewSuggestions },
    );
    expect(next.phase).toBe(ResumeRevisionPhase.Suggested);
  });

  test("ReviewSuggestions is a no-op without an analysis", () => {
    const current = state({ phase: ResumeRevisionPhase.Editing });
    const next = reduceResumeRevision(current, {
      kind: ResumeRevisionDispatchKind.ReviewSuggestions,
    });
    expect(next).toBe(current);
  });

  test("ApplySuggestion writes the replacement into the anchored description", () => {
    const next = reduceResumeRevision(state(), {
      kind: ResumeRevisionDispatchKind.ApplySuggestion,
      suggestion: suggestion(),
    });
    expect(next.phase).toBe(ResumeRevisionPhase.Editing);
    expect(next.draft.experiences[0]?.description).toBe("Cut latency 40%");
    expect(next.appliedSuggestionIds).toEqual(["suggestion-0"]);
  });

  test("ApplySuggestion for the title field leaves the description untouched", () => {
    const next = reduceResumeRevision(state(), {
      kind: ResumeRevisionDispatchKind.ApplySuggestion,
      suggestion: suggestion({
        field: ResumeSuggestionField.Title,
        suggestedText: "Senior Engineer",
      }),
    });
    expect(next.draft.experiences[0]?.title).toBe("Senior Engineer");
    expect(next.draft.experiences[0]?.description).toBe("Built things");
  });

  test("ApplySuggestion does not record the same id twice", () => {
    const next = reduceResumeRevision(
      state({ appliedSuggestionIds: ["suggestion-0"] }),
      { kind: ResumeRevisionDispatchKind.ApplySuggestion, suggestion: suggestion() },
    );
    expect(next.appliedSuggestionIds).toEqual(["suggestion-0"]);
  });

  test("StartPreview clears the stale url and only fires from Editing", () => {
    const previewing = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Editing, previewUrl: "old-url" }),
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

    const current = state({ phase: ResumeRevisionPhase.Editing });
    expect(
      reduceResumeRevision(current, {
        kind: ResumeRevisionDispatchKind.PreviewReady,
        previewUrl: "signed",
      }),
    ).toBe(current);
  });

  test("StartApply only advances from Previewing", () => {
    const applying = reduceResumeRevision(
      state({ phase: ResumeRevisionPhase.Previewing, previewUrl: "signed" }),
      { kind: ResumeRevisionDispatchKind.StartApply },
    );
    expect(applying.phase).toBe(ResumeRevisionPhase.Applying);

    const current = state({ phase: ResumeRevisionPhase.Editing });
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
      state({ phase: ResumeRevisionPhase.Editing, errorMessage: "oops" }),
      { kind: ResumeRevisionDispatchKind.DismissError },
    );
    expect(next.phase).toBe(ResumeRevisionPhase.Editing);
    expect(next.errorMessage).toBeNull();
  });
});
