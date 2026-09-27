import type {
  ParsedFilterQuery,
  ParseFilterQueryInput,
} from "@/lib/types/filter-query";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A token with an unknown key stays in the free text rather than vanishing, so
// a typo still narrows the list by name instead of silently matching everything.
/** Split a filter query like `stage=screening,offer lang=go queue` into qualifiers and free text. */
export function parseFilterQuery<TKey extends string>({
  query,
  qualifierKeys,
}: ParseFilterQueryInput<TKey>): ParsedFilterQuery<TKey> {
  const tokens = query.split(/\s+/).filter((token) => token.length > 0);

  return tokens.reduce<ParsedFilterQuery<TKey>>(
    (parsed, token) => {
      const separatorIndex = token.indexOf("=");
      const key = token.slice(0, separatorIndex);
      const isKnownKey =
        separatorIndex > 0 && qualifierKeys.some((known) => known === key);

      if (!isKnownKey) {
        return {
          ...parsed,
          text: parsed.text.length === 0 ? token : `${parsed.text} ${token}`,
        };
      }

      const qualifierKey = key as TKey;
      const existingValues = parsed.qualifiers[qualifierKey] ?? [];
      const addedValues = token
        .slice(separatorIndex + 1)
        .split(",")
        .map((value) => value.trim())
        .filter((value) => value.length > 0);

      // A half-typed `stage=` filters nothing yet, and must not search names for "stage=".
      if (addedValues.length === 0) return parsed;

      return {
        ...parsed,
        qualifiers: {
          ...parsed.qualifiers,
          [qualifierKey]: [...new Set([...existingValues, ...addedValues])],
        },
      };
    },
    { qualifiers: {}, text: "" },
  );
}
