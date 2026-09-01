import { normalizeSkillName } from "@/lib/helpers/resume/normalize-skill-name";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Whole-token rather than substring: "Go" appears inside "going" and "algorithm"
// contains "R", and a substring match would tag half the corpus with both.
/** Find which of the candidate's skills a piece of resume prose actually names. */
export function matchLanguagesInText(
  text: string,
  normalizedSkillNames: string[],
): string[] {
  // Dots, pluses, and hashes stay inside a token so Node.js, C++, and C# survive.
  // A trailing dot is sentence punctuation, and it must come off before
  // normalizing: the alias map is consulted before punctuation is stripped, so
  // "Postgres." would otherwise miss the alias that "Postgres" hits.
  const tokens = new Set(
    text
      .split(/[^A-Za-z0-9+#.]+/)
      .map((token) => normalizeSkillName(token.replace(/\.+$/, "")))
      .filter((token) => token.length > 0),
  );

  return normalizedSkillNames.filter((skill) => tokens.has(skill));
}
