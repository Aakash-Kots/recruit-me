import {
  COPILOT_CITATION_KEY_PATTERNS,
  COPILOT_UUID_PATTERN,
} from "@/lib/constants/copilot";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Link targets carry ids on purpose (they become pills and chips), and code may
// quote a command verbatim, so neither is scrubbed.
const PROTECTED_SPANS = /(```[\s\S]*?(?:```|$)|`[^`\n]*`|\]\([^)\s]*\))/;

// An evidence key, a UUID with or without an entity code, or a full commit sha,
// with any `roleId:` or `id` label in front, which means nothing once the id is gone.
const RAW_ID = new RegExp(
  `(?:\\b(?:[a-z]+Id|[Ii]ds?|[Kk]eys?)[ \\t]*[:=]?[ \\t]*)?(?<!\\w)(?:${[
    ...Object.values(COPILOT_CITATION_KEY_PATTERNS),
    `(?:[A-Z]:)?${COPILOT_UUID_PATTERN}`,
    "[0-9a-f]{40}",
  ].join("|")})(?![\\w-])`,
  "g",
);

// Applied only where an id was removed, so untouched prose keeps its exact spacing.
const TIDY_STEPS: readonly (readonly [RegExp, string])[] = [
  [/[ \t]*,(?:[ \t]*,)+/g, ","],
  [/([([])[ \t]*[,;][ \t]*/g, "$1"],
  [/[ \t]*[,;][ \t]*([)\]])/g, "$1"],
  [/[ \t]*\([ \t]*\)/g, ""],
  [/[ \t]*\[\]/g, ""],
  [/(\S)[ \t]{2,}/g, "$1 "],
  [/[ \t]+([.,;:!?])/g, "$1"],
  [/[ \t]+$/gm, ""],
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One unprotected stretch of prose with its ids removed and the gaps they left closed. */
function scrubProse(prose: string): string {
  const scrubbed = prose.replace(RAW_ID, "");
  if (scrubbed === prose) return prose;
  return TIDY_STEPS.reduce(
    (text, [pattern, replacement]) => text.replace(pattern, replacement),
    scrubbed,
  );
}

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// The prompt already forbids ids in prose; this is the backstop for a model that
// writes one anyway, and for answers stored before that rule existed.
/** An answer's Markdown with every id and evidence key outside link targets and code removed. */
export function scrubCopilotRawIds(text: string): string {
  return text
    .split(PROTECTED_SPANS)
    .map((part, index) => (index % 2 === 0 ? scrubProse(part) : part))
    .join("");
}
