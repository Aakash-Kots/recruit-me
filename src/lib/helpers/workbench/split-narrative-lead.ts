import type { NarrativeLead } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PARAGRAPH_BREAK = /\n\s*\n/;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A markdown narrative split at its first blank line into a lead paragraph and the rest. */
export function splitNarrativeLead(narrative: string): NarrativeLead {
  const trimmed = narrative.trim();
  const match = PARAGRAPH_BREAK.exec(trimmed);
  if (match === null) return { lead: trimmed, rest: null };

  const rest = trimmed.slice(match.index + match[0].length).trim();
  return {
    lead: trimmed.slice(0, match.index).trim(),
    rest: rest.length === 0 ? null : rest,
  };
}
