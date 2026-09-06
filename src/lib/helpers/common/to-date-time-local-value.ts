// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// <input type="datetime-local"> holds a wall clock with no zone, so the instant
// has to be broken into the reader's own local parts rather than serialized.
/** An instant as "YYYY-MM-DDTHH:mm", which is what a datetime-local input reads. */
export function toDateTimeLocalValue(value: Date): string {
  const pad = (part: number) => String(part).padStart(2, "0");

  return [
    `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`,
    `${pad(value.getHours())}:${pad(value.getMinutes())}`,
  ].join("T");
}
