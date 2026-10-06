import { CAPTURE_QUERY_PREVIEW_CHARS } from "@/lib/constants/capture";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Free text flattened to one line and cut to the preview length. */
export function toCapturePreview(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= CAPTURE_QUERY_PREVIEW_CHARS
    ? flat
    : `${flat.slice(0, CAPTURE_QUERY_PREVIEW_CHARS)}…`;
}
