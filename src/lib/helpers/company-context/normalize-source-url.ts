import {
  URL_SOURCE_MAX_URL_LENGTH,
  URL_SOURCE_TRACKING_PARAM_PREFIX,
  URL_SOURCE_TRACKING_PARAMS,
} from "@/lib/constants/company-context";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ACCEPTED_PROTOCOLS: readonly string[] = ["http:", "https:"];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Compares the decoded key but keeps the raw pair, so re-encoding never changes the URL.
function isTrackingQueryPair(pair: string): boolean {
  const lowerKey = (new URLSearchParams(pair).keys().next().value ?? "").toLowerCase();
  return (
    URL_SOURCE_TRACKING_PARAMS.includes(lowerKey) ||
    lowerKey.startsWith(URL_SOURCE_TRACKING_PARAM_PREFIX)
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Path case and trailing slashes are kept: servers treat them as different pages.
/** A URL's one spelling as a crawl's external id, or null when a crawl may not hold it. */
export function normalizeSourceUrl(raw: string | URL): string | null {
  if (typeof raw === "string" && !URL.canParse(raw)) return null;
  const url = new URL(raw);
  if (!ACCEPTED_PROTOCOLS.includes(url.protocol)) return null;
  if (url.username !== "" || url.password !== "") return null;

  const queryPairs = url.search
    .slice(1)
    .split("&")
    .filter((pair) => pair !== "" && !isTrackingQueryPair(pair))
    .toSorted();
  const query = queryPairs.length > 0 ? `?${queryPairs.join("&")}` : "";
  const normalized = `${url.protocol}//${url.host}${url.pathname || "/"}${query}`;

  return normalized.length > URL_SOURCE_MAX_URL_LENGTH ? null : normalized;
}
