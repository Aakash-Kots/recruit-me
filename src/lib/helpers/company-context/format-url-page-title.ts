// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A readable stand-in title for a page that names none: its last path segment, else its host. */
export function formatUrlPageTitle(url: string): string {
  if (!URL.canParse(url)) return url;
  const { hostname, pathname } = new URL(url);
  const lastSegment = pathname.split("/").findLast((segment) => segment !== "");
  if (lastSegment === undefined) return hostname;
  try {
    return decodeURIComponent(lastSegment);
  } catch {
    return lastSegment;
  }
}
