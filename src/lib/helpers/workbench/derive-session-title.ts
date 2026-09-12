import {
  WORKBENCH_DEFAULT_SESSION_TITLE,
  WORKBENCH_SESSION_TITLE_MAX_CHARS,
} from "@/lib/constants/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Leading list bullets, blockquote markers, heading hashes, and the fences that
// wrap a code block: markdown furniture a title should never begin with.
const LEADING_MARKDOWN_PATTERN = /^(?:[-*+>]\s+|#{1,6}\s+|`{3,}[^\n]*)/;

// Inline emphasis and code ticks, stripped so a title reads as plain prose.
const INLINE_MARKDOWN_PATTERN = /[*_`]+/g;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A word-boundary cut keeps the last whole word, so a title never ends mid-word;
// a single word longer than the cap is hard-sliced because there is no boundary.
function cutOnWordBoundary(text: string): string {
  if (text.length <= WORKBENCH_SESSION_TITLE_MAX_CHARS) return text;
  const capped = text.slice(0, WORKBENCH_SESSION_TITLE_MAX_CHARS);
  const lastSpace = capped.lastIndexOf(" ");
  const head = lastSpace > 0 ? capped.slice(0, lastSpace) : capped;
  return `${head.trimEnd()}…`;
}

/** Turns a prompt into a short session title, falling back to the default when empty. */
export function deriveSessionTitle(promptText: string): string {
  const firstLine = promptText
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (firstLine === undefined) return WORKBENCH_DEFAULT_SESSION_TITLE;
  const cleaned = firstLine
    .replace(LEADING_MARKDOWN_PATTERN, "")
    .replace(INLINE_MARKDOWN_PATTERN, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length === 0) return WORKBENCH_DEFAULT_SESSION_TITLE;
  return cutOnWordBoundary(cleaned);
}
