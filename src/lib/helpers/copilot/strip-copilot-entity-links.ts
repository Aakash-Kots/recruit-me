import {
  COPILOT_CITATION_LINK_SCHEME,
  COPILOT_FOCUS_PARAM_PREFIX,
} from "@/lib/constants/copilot";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// An entity or citation link as the copilot writes it: `[Name](R:<id>)` or
// `[prompt at 14:32](cite:E:<id>)`.
const ENTITY_LINK_PATTERN = new RegExp(
  `\\[([^\\]]*)\\]\\((?:(?:${Object.values(COPILOT_FOCUS_PARAM_PREFIX).join("|")}):|${COPILOT_CITATION_LINK_SCHEME})[^)\\s]+\\)`,
  "g",
);

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// A pasted answer has no thread to resolve codes against, so it keeps only the names.
/** An answer's text with each entity and citation link reduced to the text it shows. */
export function stripCopilotEntityLinks(text: string): string {
  return text.replace(ENTITY_LINK_PATTERN, "$1");
}
