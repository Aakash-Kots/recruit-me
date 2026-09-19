// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Provider tool inputs and hook payloads are `unknown`; this reads one string
// field defensively so a missing key or wrong type is a null, never a throw.
/** Read a named string field from an unknown object, or null when absent or non-string. */
export function readStringField(input: unknown, key: string): string | null {
  if (typeof input !== "object" || input === null) return null;
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "string" ? value : null;
}
