import { RoleCandidateFilterKey } from "@/lib/enums/roles";
import { toFilterToken } from "@/lib/helpers/common/to-filter-token";
import type {
  FilterRoleCandidatesInput,
  RoleCandidate,
} from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A role's candidates narrowed to a parsed filter query, most recently added first. */
export function filterRoleCandidates<T extends RoleCandidate>({
  candidates,
  filter,
}: FilterRoleCandidatesInput<T>): T[] {
  const languageTokens = (filter.qualifiers[RoleCandidateFilterKey.Lang] ?? []).map(toFilterToken);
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

  return [...matching].sort(
    (left, right) => right.createdAt.getTime() - left.createdAt.getTime(),
  );
}
