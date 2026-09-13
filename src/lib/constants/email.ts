// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Hostnames the transport resolver treats as a developer's own machine. */
export const EMAIL_LOCAL_HOSTNAMES = ["localhost", "127.0.0.1", "[::1]"] as const;

/** Any hostname ending in this is a local subdomain, e.g. `app.localhost`. */
export const EMAIL_LOCAL_HOSTNAME_SUFFIX = ".localhost";

/** The email templates' ink, shared across every template because an inbox cannot read CSS vars. */
export const EMAIL_THEME = {
  background: "#ffffff",
  foreground: "#1a1a1a",
  muted: "#666666",
  border: "#e5e5e5",
  accent: "#1f883d",
  accentForeground: "#ffffff",
} as const;
