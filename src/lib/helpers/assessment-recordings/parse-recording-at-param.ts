// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Only a full ISO timestamp counts, so a hand-edited `at=5` never seeks to 1970.
/** The instant a Recording sheet link asks to open at, or null for a missing or malformed value. */
export function parseRecordingAtParam(value: string | null): Date | null {
  if (value === null || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(value)) {
    return null;
  }
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at;
}
