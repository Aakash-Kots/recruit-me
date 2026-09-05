import { SEARCH_CANDIDATE_CARD_LANGUAGE_LIMIT } from "@/lib/constants/search-terminal";
import { formatMonthYear } from "@/lib/helpers/common/format-month-year";
import { rankLanguagesByFrequency } from "@/lib/helpers/search/rank-languages-by-frequency";
import type { CandidateFactsSource } from "@/lib/types/search-terminal";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The most recent push across the repositories carried on this source. */
function toLastActiveLabel(result: CandidateFactsSource): string | null {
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
export function buildCandidateFacts(result: CandidateFactsSource): string[] {
  const profileFacts = [
    result.headline,
    result.yearsExperience === null ? null : `${result.yearsExperience} yrs`,
    result.location,
  ].filter((fact): fact is string => fact !== null && fact.length > 0);

  if (profileFacts.length > 0) return profileFacts;

  const languages = rankLanguagesByFrequency({
    languageLists: result.repositories.map((repository) => repository.languages),
    limit: SEARCH_CANDIDATE_CARD_LANGUAGE_LIMIT,
  });
  const lastActive = toLastActiveLabel(result);

  // Deliberately no repository count. `repositories` is the shortlist this
  // query carried, capped by SEARCH_RESULT_REPOSITORY_LIMIT — counting it would
  // report "4 public repositories" for someone who has forty.
  return [
    ...(languages.length > 0 ? [languages.join(", ")] : []),
    ...(lastActive === null ? [] : [lastActive]),
  ];
}
