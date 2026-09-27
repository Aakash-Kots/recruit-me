import { ACTIVITY_SNIPPET_MAX_CHARS } from "@/lib/constants/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Collapse whitespace and clip to one bounded snippet, marking where text was dropped. */
export function clipActivitySnippet(text: string): string {
  const collapsed = text.replace(/\s+/g, " ").trim();
  return collapsed.length <= ACTIVITY_SNIPPET_MAX_CHARS
    ? collapsed
    : `${collapsed.slice(0, ACTIVITY_SNIPPET_MAX_CHARS)}…`;
}

/** The first line of a multi-line text such as a commit message, clipped to one snippet. */
export function toFirstLineSnippet(text: string): string {
  return clipActivitySnippet(text.split("\n", 1)[0] ?? "");
}
