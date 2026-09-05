import type { RankLanguagesInput } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The languages appearing across these lists, most common first. */
export function rankLanguagesByFrequency({
  languageLists,
  limit,
}: RankLanguagesInput): string[] {
  const counts = new Map<string, number>();
  for (const languages of languageLists) {
    for (const language of languages) {
      counts.set(language, (counts.get(language) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .sort(
      ([leftLanguage, leftCount], [rightLanguage, rightCount]) =>
        // Tie-broken on the name, or the row reorders between two identical runs.
        rightCount - leftCount || leftLanguage.localeCompare(rightLanguage),
    )
    .slice(0, limit)
    .map(([language]) => language);
}
