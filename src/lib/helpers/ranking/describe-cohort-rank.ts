import type { RankedCohortCandidate } from "@/lib/types/ranking";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ORDINAL_RULES = new Intl.PluralRules("en-US", { type: "ordinal" });

const ORDINAL_SUFFIXES: Readonly<Record<Intl.LDMLPluralRule, string>> = {
  zero: "th",
  one: "st",
  two: "nd",
  few: "rd",
  many: "th",
  other: "th",
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A ranked candidate's position as "3rd", or "joint 1st" when it shares the place. */
export function describeCohortRank({
  rank,
  isTied,
}: RankedCohortCandidate): string {
  const position = `${rank}${ORDINAL_SUFFIXES[ORDINAL_RULES.select(rank)]}`;
  return isTied ? `joint ${position}` : position;
}
