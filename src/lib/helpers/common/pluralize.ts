// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Render a count beside its noun, pluralised unless there is exactly one. */
export function pluralize(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
