// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Each unit is chosen from the rounded value, so 1,023.96 KB reads as "1.0 MB".
/** A byte count at a readable grain: "812 B", "14.2 KB", "3.1 MB". */
export function formatByteSize(bytes: number): string {
  if (bytes < 1_024) return `${bytes} B`;

  const tenthsOfKilobytes = Math.round(bytes / 102.4);
  if (tenthsOfKilobytes < 10_240) return `${(tenthsOfKilobytes / 10).toFixed(1)} KB`;

  return `${(bytes / 1_048_576).toFixed(1)} MB`;
}
