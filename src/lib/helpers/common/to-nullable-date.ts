// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// GitHub omits a timestamp field it has no value for in some payloads and sends
// it as null in others, so a reader has three input cases and only two outcomes.
/** Parse an optional ISO timestamp into a Date, or null when there is none. */
export function toNullableDate(value: string | null | undefined): Date | null {
  return value === null || value === undefined ? null : new Date(value);
}
