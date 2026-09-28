// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A mime type without its parameters, lowercased: `video/webm;codecs=vp9` → `video/webm`. */
export function toBaseMimeType(mimeType: string): string {
  return (mimeType.split(";")[0] ?? "").trim().toLowerCase();
}
