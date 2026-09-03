import { SearchIntentFacet } from "@/lib/enums/search-terminal";
import type { GoldenQueryIntent, SearchIntent } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Facet-scoped strings rather than three parallel comparisons: a location that
// happens to equal a language name must not count as a match, and one flat set
// is what computeSetF1 takes.
/**
 * Flatten an intent's filter fields into comparable `facet:value` strings.
 * Passing a subset of facets is how applied F1 is separated from parsed F1.
 */
export function toIntentFacets(
  intent: SearchIntent | GoldenQueryIntent,
  facets: readonly SearchIntentFacet[],
): string[] {
  const included = new Set(facets);
  const values: string[] = [];

  if (included.has(SearchIntentFacet.Language)) {
    values.push(
      ...intent.languages.map(
        (language) => `${SearchIntentFacet.Language}:${language}`,
      ),
    );
  }

  if (included.has(SearchIntentFacet.Location)) {
    // Lowercased here and nowhere else: locations are free text off the model,
    // and "Remote" against "remote" is agreement rather than a miss.
    values.push(
      ...intent.locations.map(
        (location) =>
          `${SearchIntentFacet.Location}:${location.trim().toLowerCase()}`,
      ),
    );
  }

  // Absent rather than zero when unset. A query that named no minimum and one
  // that asked for zero years are different readings, and folding them together
  // would score a parser right for being wrong.
  if (
    included.has(SearchIntentFacet.MinYears) &&
    intent.minYearsExperience !== null
  ) {
    values.push(
      `${SearchIntentFacet.MinYears}:${intent.minYearsExperience}`,
    );
  }

  return values;
}
