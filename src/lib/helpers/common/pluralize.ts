// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A noun on its own, pluralised unless the count it belongs to is exactly one. */
export function pluralNoun(count: number, noun: string): string {
  return `${noun}${count === 1 ? "" : "s"}`;
}

/** Render a count beside its noun, pluralised unless there is exactly one. */
export function pluralize(count: number, noun: string): string {
  return `${count} ${pluralNoun(count, noun)}`;
}
