// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Inlined as a literal by the bundle's --define, so a box running an old image
// can be told apart from one built after a template rebuild. "dev" means the
// daemon is running from source rather than from a built artifact.
/** The daemon build baked into the sandbox template. */
export const DAEMON_VERSION = process.env.DAEMON_VERSION ?? "dev";
