import { SEARCH_SNIPPET_MAX_CHARACTERS } from "@/lib/constants/search";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Cut a chunk down to a readable snippet without slicing mid-word. */
export function buildChunkSnippet(content: string): string {
  if (content.length <= SEARCH_SNIPPET_MAX_CHARACTERS) return content;

  const cut = content.slice(0, SEARCH_SNIPPET_MAX_CHARACTERS);
  const lastSpace = cut.lastIndexOf(" ");
  return `${lastSpace > 0 ? cut.slice(0, lastSpace) : cut}…`;
}
