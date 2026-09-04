import {
  SEARCH_TERMINAL_APPLIED_FACETS,
  SEARCH_TERMINAL_FACET_FLAGS,
} from "@/lib/constants/search-terminal";
import { SearchIntentFacet } from "@/lib/enums/search-terminal";
import { buildSearchUrl } from "@/lib/helpers/search/build-search-url";
import type { SearchIntent, SearchIntentDrop } from "@/lib/schemas";
import type { SearchIntentToken } from "@/lib/types/search-terminal";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildIntentTokensInput = {
  /** Already narrowed by the active drops, so removed filters do not reappear. */
  intent: SearchIntent;
  rawQuery: string;
  drops: SearchIntentDrop[];
  /** The workspace's search page, which every remove link navigates within. */
  searchRoute: string;
};

type TokenSource = {
  facet: SearchIntentFacet;
  value: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Every facet value the parse produced, flattened into one ordered list. */
function toTokenSources(intent: SearchIntent): TokenSource[] {
  return [
    ...intent.languages.map((value) => ({
      facet: SearchIntentFacet.Language,
      value,
    })),
    ...intent.locations.map((value) => ({
      facet: SearchIntentFacet.Location,
      value,
    })),
    ...(intent.minYearsExperience === null
      ? []
      : [
          {
            facet: SearchIntentFacet.MinYears,
            value: String(intent.minYearsExperience),
          },
        ]),
  ];
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A misparse is otherwise invisible: an invented filter returns fewer people
// with nothing to point at, and the reader concludes we have no candidates
// rather than that we misread them. A token turns that into a correction.
/** Render a parsed intent as removable filter tokens. */
export function buildIntentTokens({
  intent,
  rawQuery,
  drops,
  searchRoute,
}: BuildIntentTokensInput): SearchIntentToken[] {
  return toTokenSources(intent).map((source) => ({
    facet: source.facet,
    value: source.value,
    label: `${SEARCH_TERMINAL_FACET_FLAGS[source.facet]}=${source.value}`,
    removeHref: buildSearchUrl({
      query: rawQuery,
      drops: [...drops, { facet: source.facet, value: source.value }],
      route: searchRoute,
    }),
    isApplied: SEARCH_TERMINAL_APPLIED_FACETS.includes(source.facet),
  }));
}
