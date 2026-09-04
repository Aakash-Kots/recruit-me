import { RESUME_EDITABLE_BLOCK_KINDS } from "@/lib/constants/resume-revision";
import { readDraftBlockText } from "@/lib/helpers/resume-revision/read-draft-block-text";
import { writeDraftBlockText } from "@/lib/helpers/resume-revision/write-draft-block-text";
import type {
  ApplySuggestionToDraftInput,
  ResumeSuggestionApplication,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Write a suggestion's replacement text into the block it anchors to, capturing
 * what that block read before so Undo restores it exactly. A suggestion with no
 * rewrite, no anchor, or an anchor the reader cannot edit leaves the draft alone.
 */
export function applySuggestionToDraft(
  input: ApplySuggestionToDraftInput,
): ResumeSuggestionApplication {
  const { draft, header, suggestion } = input;
  const anchor = suggestion.anchor;

  if (
    suggestion.suggestedText === null ||
    anchor === null ||
    !RESUME_EDITABLE_BLOCK_KINDS.includes(anchor.kind)
  ) {
    return { draft, applied: null };
  }

  const previousText = readDraftBlockText({ draft, header, anchor });
  const next = writeDraftBlockText({
    draft,
    anchor,
    text: suggestion.suggestedText,
  });
  if (next === draft) return { draft, applied: null };

  return {
    draft: next,
    applied: { suggestionId: suggestion.id, anchor, previousText },
  };
}
