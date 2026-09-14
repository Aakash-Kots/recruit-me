import type { FormatFilterQueryInput } from "@/lib/types/filter-query";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Write a parsed filter query back out as `key=a,b … text`, the inverse of parseFilterQuery. */
export function formatFilterQuery<TKey extends string>({
  parsed,
  qualifierKeys,
}: FormatFilterQueryInput<TKey>): string {
  const qualifierTokens = qualifierKeys.flatMap((key) => {
    const values = parsed.qualifiers[key] ?? [];
    return values.length === 0 ? [] : [`${key}=${values.join(",")}`];
  });
  const text = parsed.text.trim();

  return [...qualifierTokens, ...(text.length === 0 ? [] : [text])].join(" ");
}
