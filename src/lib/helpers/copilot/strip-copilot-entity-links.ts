import { COPILOT_FOCUS_PARAM_PREFIX } from "@/lib/constants/copilot";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// An entity link as the copilot writes it: `[Name](R:<id>)`.
const ENTITY_LINK_PATTERN = new RegExp(
  `\\[([^\\]]*)\\]\\((?:${Object.values(COPILOT_FOCUS_PARAM_PREFIX).join("|")}):[^)\\s]+\\)`,
  "g",
);

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// A pasted answer has no thread to resolve codes against, so it keeps only the names.
/** An answer's text with each entity link reduced to the name it shows. */
export function stripCopilotEntityLinks(text: string): string {
  return text.replace(ENTITY_LINK_PATTERN, "$1");
}
