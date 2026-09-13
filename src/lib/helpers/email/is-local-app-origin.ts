import {
  EMAIL_LOCAL_HOSTNAMES,
  EMAIL_LOCAL_HOSTNAME_SUFFIX,
} from "@/lib/constants/email";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Keyed on the app's origin, not NODE_ENV: the Hono container never sets
// NODE_ENV, and production must never print live links to its logs.
/** Whether the app's own origin is a developer's machine, where emails may print instead of send. */
export function isLocalAppOrigin(appUrl: string): boolean {
  const { hostname } = new URL(appUrl);
  return (
    (EMAIL_LOCAL_HOSTNAMES as readonly string[]).includes(hostname) ||
    hostname.endsWith(EMAIL_LOCAL_HOSTNAME_SUFFIX)
  );
}
