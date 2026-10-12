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

/** A whole number as an English ordinal, such as "3rd" or "72nd". */
export function formatOrdinal(value: number): string {
  return `${value}${ORDINAL_SUFFIXES[ORDINAL_RULES.select(value)]}`;
}
