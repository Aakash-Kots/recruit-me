import { searchIntentDropSchema, type SearchIntentDrop } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A malformed drop is dropped rather than rejected. A hand-edited URL should
// cost the filter it named, not the whole search.
/** Read `facet:value` drop parameters out of the URL. */
export function parseSearchIntentDrops(
  raw: string | string[] | undefined,
): SearchIntentDrop[] {
  if (raw === undefined) return [];

  return (Array.isArray(raw) ? raw : [raw])
    .map((entry) => {
      const separator = entry.indexOf(":");
      if (separator === -1) return null;

      return searchIntentDropSchema.safeParse({
        facet: entry.slice(0, separator),
        value: entry.slice(separator + 1),
      });
    })
    .flatMap((parsed) => (parsed?.success ? [parsed.data] : []));
}
