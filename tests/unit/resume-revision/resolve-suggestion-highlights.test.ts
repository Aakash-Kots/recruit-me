import { describe, expect, test } from "vitest";
import { RESUME_BLOCK_SECTIONS } from "@/lib/constants/resume-revision";
import {
  ResumeBlockKind,
  ResumeHighlightScope,
  ResumeHighlightStatus,
  ResumeSuggestionSeverity,
} from "@/lib/enums/resume-revision";
import { resolveSuggestionHighlights } from "@/lib/helpers/resume-revision/resolve-suggestion-highlights";
import { toResumeBlockId } from "@/lib/helpers/resume-revision/to-resume-block-id";
import type {
  ResumeBlockAnchor,
  ResumeDocumentBlock,
  ResumeRevisionSuggestion,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DESCRIPTION_ANCHOR: ResumeBlockAnchor = {
  kind: ResumeBlockKind.ExperienceDescription,
  entryIndex: 0,
};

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

function suggestion(
  overrides: Partial<ResumeRevisionSuggestion> = {},
): ResumeRevisionSuggestion {
  return {
    id: "suggestion-0",
    anchor: DESCRIPTION_ANCHOR,
    resumeExperienceId: "exp-1",
    severity: ResumeSuggestionSeverity.High,
    issue: "No outcomes",
    recommendation: "Add a metric",
    suggestedText: null,
    sourceQuote: null,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveSuggestionHighlights", () => {
  test("a quote that is found marks the exact span it occupies", () => {
    const [highlight] = resolveSuggestionHighlights({
      blocks: [block(DESCRIPTION_ANCHOR, "Led the team and cut latency 40%.")],
      suggestions: [suggestion({ sourceQuote: "cut latency 40%" })],
      appliedSuggestions: [],
    });
    expect(highlight?.scope).toBe(ResumeHighlightScope.Span);
    expect(highlight?.blockId).toBe("experience-description#1");
    expect(highlight?.range).toEqual({ start: 17, end: 32 });
  });

  // A model that mistranscribed a quote still named the block correctly, and
  // dropping a real suggestion over a curly apostrophe is the worse error.
  test("a quote that cannot be found falls back to the whole block", () => {
    const [highlight] = resolveSuggestionHighlights({
      blocks: [block(DESCRIPTION_ANCHOR, "Led the team.")],
      suggestions: [suggestion({ sourceQuote: "shipped Kubernetes at scale" })],
      appliedSuggestions: [],
    });
    expect(highlight?.scope).toBe(ResumeHighlightScope.Block);
    expect(highlight?.blockId).toBe("experience-description#1");
    expect(highlight?.range).toBeNull();
  });

  test("a suggestion with no quote marks its block without a range", () => {
    const [highlight] = resolveSuggestionHighlights({
      blocks: [block(DESCRIPTION_ANCHOR, "Led the team.")],
      suggestions: [suggestion()],
      appliedSuggestions: [],
    });
    expect(highlight?.scope).toBe(ResumeHighlightScope.Block);
    expect(highlight?.status).toBe(ResumeHighlightStatus.Pending);
  });

  test("a suggestion about the resume as a whole is pending, not stale", () => {
    const [highlight] = resolveSuggestionHighlights({
      blocks: [block(DESCRIPTION_ANCHOR, "Led the team.")],
      suggestions: [suggestion({ anchor: null })],
      appliedSuggestions: [],
    });
    expect(highlight?.blockId).toBeNull();
    expect(highlight?.status).toBe(ResumeHighlightStatus.Pending);
  });

  test("an anchor whose block no longer exists goes stale", () => {
    const [highlight] = resolveSuggestionHighlights({
      blocks: [],
      suggestions: [suggestion()],
      appliedSuggestions: [],
    });
    expect(highlight?.status).toBe(ResumeHighlightStatus.Stale);
    expect(highlight?.blockId).toBeNull();
  });

  test("an applied suggestion keeps its mark and reports as applied", () => {
    const [highlight] = resolveSuggestionHighlights({
      blocks: [block(DESCRIPTION_ANCHOR, "Cut latency 40%.")],
      suggestions: [suggestion({ sourceQuote: "Cut latency 40%" })],
      appliedSuggestions: [
        {
          suggestionId: "suggestion-0",
          anchor: DESCRIPTION_ANCHOR,
          previousText: "Led the team.",
        },
      ],
    });
    expect(highlight?.status).toBe(ResumeHighlightStatus.Applied);
    expect(highlight?.scope).toBe(ResumeHighlightScope.Span);
  });

  // Highlights are derived on every render rather than stored, so an edit that
  // invalidates a quote degrades the mark instead of pointing at wrong text.
  test("editing the text out from under a quote degrades the span to a block", () => {
    const [highlight] = resolveSuggestionHighlights({
      blocks: [block(DESCRIPTION_ANCHOR, "Rewrote it completely.")],
      suggestions: [suggestion({ sourceQuote: "cut latency 40%" })],
      appliedSuggestions: [],
    });
    expect(highlight?.scope).toBe(ResumeHighlightScope.Block);
  });

  test("every suggestion resolves to exactly one highlight, in order", () => {
    const highlights = resolveSuggestionHighlights({
      blocks: [block(DESCRIPTION_ANCHOR, "Led the team.")],
      suggestions: [
        suggestion({ id: "suggestion-0" }),
        suggestion({ id: "suggestion-1", anchor: null }),
      ],
      appliedSuggestions: [],
    });
    expect(highlights.map((highlight) => highlight.suggestionId)).toEqual([
      "suggestion-0",
      "suggestion-1",
    ]);
  });
});
