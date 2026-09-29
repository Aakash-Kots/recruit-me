// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Read a numeric field off an unknown record, or nothing when it is unusable. */
export function readFiniteNumber(source: unknown, key: string): number | null {
  if (source === null || typeof source !== "object") return null;
  const value = (source as Record<string, unknown>)[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Read a nested value off an unknown record, or null when absent. */
export function readRecord(source: unknown, key: string): unknown {
  if (source === null || typeof source !== "object") return null;
  return (source as Record<string, unknown>)[key] ?? null;
}

/** Read a string field off an unknown record, or null when it is not a string. */
export function readString(source: unknown, key: string): string | null {
  const value = readRecord(source, key);
  return typeof value === "string" ? value : null;
}
