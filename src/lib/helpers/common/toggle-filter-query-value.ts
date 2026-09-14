import { formatFilterQuery } from "@/lib/helpers/common/format-filter-query";
import { parseFilterQuery } from "@/lib/helpers/common/parse-filter-query";
import { toFilterToken } from "@/lib/helpers/common/to-filter-token";
import type { ToggleFilterQueryValueInput } from "@/lib/types/filter-query";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Values are compared as tokens, so a menu unticks a hand-typed `stage=Take-home`
// as readily as the `take-home` it wrote itself.
/** Add a qualifier value to a filter box query, or remove it when already present. */
export function toggleFilterQueryValue<TKey extends string>({
  query,
  qualifierKeys,
  key,
  value,
}: ToggleFilterQueryValueInput<TKey>): string {
  const parsed = parseFilterQuery({ query, qualifierKeys });
  const token = toFilterToken(value);
  const existingValues = parsed.qualifiers[key] ?? [];
  const isPresent = existingValues.some((entry) => toFilterToken(entry) === token);
  const nextValues = isPresent
    ? existingValues.filter((entry) => toFilterToken(entry) !== token)
    : [...existingValues, token];

  return formatFilterQuery({
    parsed: {
      ...parsed,
      qualifiers: { ...parsed.qualifiers, [key]: nextValues },
    },
    qualifierKeys,
  });
}
