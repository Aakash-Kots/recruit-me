import {
  ResumeHighlightScope,
  ResumeHighlightStatus,
} from "@/lib/enums/resume-revision";
import { locateQuoteInBlock } from "@/lib/helpers/resume-revision/locate-quote-in-block";
import { toResumeBlockId } from "@/lib/helpers/resume-revision/to-resume-block-id";
import type {
  ResumeAppliedSuggestion,
  ResumeDocumentBlock,
  ResumeRevisionSuggestion,
  ResumeSuggestionHighlight,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveSuggestionHighlightsInput = {
  blocks: ResumeDocumentBlock[];
  suggestions: ResumeRevisionSuggestion[];
  appliedSuggestions: ResumeAppliedSuggestion[];
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Place every suggestion against the draft as it currently reads. Derived on
 * each render rather than stored, so an edit that invalidates a quote degrades
 * the mark from a span to the whole block instead of pointing at wrong text.
 */
export function resolveSuggestionHighlights(
  input: ResolveSuggestionHighlightsInput,
): ResumeSuggestionHighlight[] {
  const blocksById = new Map(input.blocks.map((block) => [block.id, block]));
  const appliedIds = new Set(
    input.appliedSuggestions.map((applied) => applied.suggestionId),
  );

  return input.suggestions.map((suggestion) => {
    const status = appliedIds.has(suggestion.id)
      ? ResumeHighlightStatus.Applied
      : ResumeHighlightStatus.Pending;

    // No anchor means the model wrote about the resume as a whole, which is a
    // real suggestion with nowhere to point — not a stale one.
    if (suggestion.anchor === null) {
      return {
        suggestionId: suggestion.id,
        blockId: null,
        scope: ResumeHighlightScope.Block,
        status,
        range: null,
      };
    }

    const block = blocksById.get(toResumeBlockId(suggestion.anchor));
    if (!block) {
      return {
        suggestionId: suggestion.id,
        blockId: null,
        scope: ResumeHighlightScope.Block,
        status: ResumeHighlightStatus.Stale,
        range: null,
      };
    }

    const range =
      suggestion.sourceQuote === null
        ? null
        : locateQuoteInBlock({
            blockText: block.text,
            quote: suggestion.sourceQuote,
          });

    return {
      suggestionId: suggestion.id,
      blockId: block.id,
      scope: range === null ? ResumeHighlightScope.Block : ResumeHighlightScope.Span,
      status,
      range,
    };
  });
}
