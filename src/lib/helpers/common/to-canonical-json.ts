// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Keys are sorted so two copies of one value that list the same fields in
// different orders serialise, and so hash or compare, the same.
/** A JSON value serialised with every object's keys in sorted order. */
export function toCanonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((entry) => toCanonicalJson(entry)).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const fields = Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(
        ([key, entry]) => `${JSON.stringify(key)}:${toCanonicalJson(entry)}`,
      );
    return `{${fields.join(",")}}`;
  }
  return JSON.stringify(value);
}
