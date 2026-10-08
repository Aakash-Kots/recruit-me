import { HARNESS_PROMPT_WRAPPER_TAGS } from "@/lib/constants/harness";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LEADING_WRAPPER_PATTERN = new RegExp(
  `^\\s*<(${HARNESS_PROMPT_WRAPPER_TAGS.join("|")})(\\s[^>]*)?>[\\s\\S]*?</\\1>\\s*`,
);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function stripLeadingWrappers(prompt: string): string {
  const match = LEADING_WRAPPER_PATTERN.exec(prompt);
  return match === null
    ? prompt
    : stripLeadingWrappers(prompt.slice(match[0].length));
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Only blocks at the very start are wrappers; a prompt that is nothing but
// wrappers is kept whole, since there is no candidate text to show instead.
/** A prompt without the launcher wrapper blocks prepended ahead of the candidate's text. */
export function stripPromptWrappers(prompt: string): string {
  const stripped = stripLeadingWrappers(prompt);
  return stripped.trim() === "" ? prompt : stripped;
}
