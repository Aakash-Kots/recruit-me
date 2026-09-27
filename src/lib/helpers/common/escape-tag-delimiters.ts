// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Escape every angle bracket so untrusted text can never open or close a markup tag. */
export function escapeTagDelimiters(text: string): string {
  return text.replaceAll("<", "\\u003c").replaceAll(">", "\\u003e");
}
