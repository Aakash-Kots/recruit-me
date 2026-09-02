import { SearchIntentFacet } from "@/lib/enums/search-terminal";
import type { SearchIntent, SearchIntentDrop } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether the recruiter struck this exact facet value off the parse. */
function isDropped(
  drops: SearchIntentDrop[],
  facet: SearchIntentFacet,
  value: string,
): boolean {
  return drops.some(
    (drop) =>
      drop.facet === facet &&
      drop.value.toLowerCase() === value.toLowerCase(),
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Applied after the intent cache read, never folded into its key. The cache is
// keyed on the query, the rubric version, and the model; adding drops would
// multiply the key space and re-pay for a parse on every chip removal, which is
// exactly what makes removing one cheap enough to encourage.
/** Narrow a parsed intent by the filters the recruiter removed. */
export function applyIntentOverrides(
  intent: SearchIntent,
  drops: SearchIntentDrop[],
): SearchIntent {
  if (drops.length === 0) return intent;

  return {
    ...intent,
    languages: intent.languages.filter(
      (language) => !isDropped(drops, SearchIntentFacet.Language, language),
    ),
    locations: intent.locations.filter(
      (location) => !isDropped(drops, SearchIntentFacet.Location, location),
    ),
    // Dropping the years filter is a single act whatever value it held, so the
    // drop's value is not compared — only its presence.
    minYearsExperience: drops.some(
      (drop) => drop.facet === SearchIntentFacet.MinYears,
    )
      ? null
      : intent.minYearsExperience,
  };
}
