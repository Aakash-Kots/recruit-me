// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Array.from walks code points rather than UTF-16 units, so a name starting
// with an astral character keeps a whole glyph instead of half a surrogate pair.
/** Up to two uppercase initials from a display name, or an empty string when there is no name. */
export function toInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter((word) => word.length > 0);
  const firstWord = words[0];
  if (firstWord === undefined) return "";

  const lastWord = words.length > 1 ? words[words.length - 1] : undefined;
  const firstInitial = Array.from(firstWord)[0] ?? "";
  const lastInitial = lastWord === undefined ? "" : (Array.from(lastWord)[0] ?? "");

  return `${firstInitial}${lastInitial}`.toUpperCase();
}
