import { SEARCH_CANDIDATE_CARD_LANGUAGE_LIMIT } from "@/lib/constants/search-terminal";
import { formatMonthYear } from "@/lib/helpers/common/format-month-year";
import type { SearchTerminalResult } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The languages this person's repositories are written in, most common first. */
function toTopLanguages(result: SearchTerminalResult): string[] {
  const counts = new Map<string, number>();
  for (const repository of result.repositories) {
    for (const language of repository.languages) {
      counts.set(language, (counts.get(language) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .sort(
      ([leftLanguage, leftCount], [rightLanguage, rightCount]) =>
        // Tie-broken on the name, or the row reorders between two identical runs.
        rightCount - leftCount || leftLanguage.localeCompare(rightLanguage),
    )
    .slice(0, SEARCH_CANDIDATE_CARD_LANGUAGE_LIMIT)
    .map(([language]) => language);
}

/** The most recent push across the repositories carried on this result. */
function toLastActiveLabel(result: SearchTerminalResult): string | null {
  const timestamps = result.repositories
    .map((repository) => repository.lastActiveAt)
    .filter((value): value is string => value !== null);
  if (timestamps.length === 0) return null;

  // ISO-8601 sorts lexicographically, so the newest is the largest string and
  // no Date has to be constructed to find it.
  const newest = timestamps.reduce((latest, value) =>
    value > latest ? value : latest,
  );
  const month = formatMonthYear(newest);
  return month === null ? null : `active ${month}`;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// candidate_profile.headline, .location and .years_experience have no writer
// yet, so every profile is three nulls today. Falling back to facts the GitHub
// ingestion actually produced is what stops a card from reading as broken; when
// those columns start filling, the profile fields win without a code change.
/** The one-line facts row under a candidate's name, best available source first. */
export function buildCandidateFacts(result: SearchTerminalResult): string[] {
  const profileFacts = [
    result.headline,
    result.yearsExperience === null ? null : `${result.yearsExperience} yrs`,
    result.location,
  ].filter((fact): fact is string => fact !== null && fact.length > 0);

  if (profileFacts.length > 0) return profileFacts;

  const languages = toTopLanguages(result);
  const lastActive = toLastActiveLabel(result);

  // Deliberately no repository count. `repositories` is the shortlist this
  // query carried, capped by SEARCH_RESULT_REPOSITORY_LIMIT — counting it would
  // report "4 public repositories" for someone who has forty.
  return [
    ...(languages.length > 0 ? [languages.join(", ")] : []),
    ...(lastActive === null ? [] : [lastActive]),
  ];
}
