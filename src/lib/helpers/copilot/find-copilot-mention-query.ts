import { COPILOT_MENTION_QUERY_MAX_CHARS } from "@/lib/constants/copilot";
import type {
  CopilotMentionQuery,
  CopilotMentionRemoval,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindCopilotMentionQueryInput = {
  text: string;
  caret: number;
};

type RemoveCopilotMentionQueryInput = {
  text: string;
  /** Where the mention's `@` sits. */
  start: number;
  caret: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Is this character a space, tab or line break? */
function isWhitespace(character: string | undefined): boolean {
  return character !== undefined && /\s/.test(character);
}

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// Only the `@` nearest the caret counts, and only when it opens a word, so an email
// address never triggers. Spaces may follow ("@Priya Sh") but a line break may not.
/** The `@query` the caret sits in, or null when the caret is not in one. */
export function findCopilotMentionQuery({
  text,
  caret,
}: FindCopilotMentionQueryInput): CopilotMentionQuery | null {
  const end = Math.min(Math.max(caret, 0), text.length);
  if (end === 0) return null;
  const start = text.lastIndexOf("@", end - 1);
  if (start === -1) return null;
  if (start > 0 && !isWhitespace(text[start - 1])) return null;
  if (isWhitespace(text[start + 1]) && start + 1 < end) return null;

  const query = text.slice(start + 1, end);
  if (query.includes("\n")) return null;
  if (query.length > COPILOT_MENTION_QUERY_MAX_CHARS) return null;
  return { start, query };
}

// The chip replaces the typed `@query`, so the prose around it closes up: a space
// left on both sides of the cut is collapsed to one, and none is left at the start.
/** The draft with a picked mention's `@query` cut out, and where the caret lands. */
export function removeCopilotMentionQuery({
  text,
  start,
  caret,
}: RemoveCopilotMentionQueryInput): CopilotMentionRemoval {
  const before = text.slice(0, start);
  const after = text.slice(caret);
  const isSeamDoubled =
    after.startsWith(" ") && (before.length === 0 || before.endsWith(" "));
  return {
    text: before + (isSeamDoubled ? after.slice(1) : after),
    caret: before.length,
  };
}
