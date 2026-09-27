import { RoleLeadFilterKey, RoleLeadSort } from "@/lib/enums/roles";
import { toFilterToken } from "@/lib/helpers/common/to-filter-token";
import type {
  FilterRoleCandidatesInput,
  RoleCandidate,
} from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The decision tab is applied by the caller after this, so every tab's count
// agrees with the language and text filters in force.
/** A role's candidates narrowed to a parsed filter query and ordered by the chosen sort. */
export function filterRoleCandidates<T extends RoleCandidate>({
  candidates,
  filter,
  sort,
}: FilterRoleCandidatesInput<T>): T[] {
  const languageTokens = (filter.qualifiers[RoleLeadFilterKey.Lang] ?? []).map(toFilterToken);
  const words = filter.text
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word.length > 0);

  const matching = candidates.filter((entry) => {
    const isLanguageMatch =
      languageTokens.length === 0 ||
      entry.languages.some((language) => languageTokens.includes(toFilterToken(language)));
    const searchableText = `${entry.candidate.name} ${entry.candidate.headline ?? ""}`.toLowerCase();
    return isLanguageMatch && words.every((word) => searchableText.includes(word));
  });

  switch (sort) {
    case RoleLeadSort.Added:
      return [...matching].sort(
        (left, right) => right.createdAt.getTime() - left.createdAt.getTime(),
      );
    case RoleLeadSort.Name:
      return [...matching].sort((left, right) =>
        left.candidate.name.localeCompare(right.candidate.name),
      );
  }
}
