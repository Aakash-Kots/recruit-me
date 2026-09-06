// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DISPLAY_NAME_FALLBACK = "Unnamed candidate";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// `??` rather than `||`: an empty display name is a write bug worth seeing,
// not a missing one worth papering over.
/** A profile's display name, falling back while display_name is still nullable. */
export function toCandidateDisplayName(displayName: string | null): string {
  return displayName ?? DISPLAY_NAME_FALLBACK;
}
