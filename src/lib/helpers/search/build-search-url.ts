import {
  SEARCH_DROP_PARAM,
  SEARCH_ORGANIZATION_PARAM,
  SEARCH_QUERY_PARAM,
} from "@/lib/constants/search-terminal";
import type { SearchIntentDrop } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildSearchUrlInput = {
  query: string;
  drops: SearchIntentDrop[];
  /** The page a token links to, or the endpoint the stream is opened against. */
  route: string;
  /** Set on the stream URL only, naming the workspace the run is charged to. */
  organizationId?: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Build a search URL for one query and the filters struck off it. */
export function buildSearchUrl({
  query,
  drops,
  route,
  organizationId,
}: BuildSearchUrlInput): string {
  const entries: string[][] = [
    [SEARCH_QUERY_PARAM, query],
    ...drops.map((drop) => [SEARCH_DROP_PARAM, `${drop.facet}:${drop.value}`]),
    ...(organizationId === undefined
      ? []
      : [[SEARCH_ORGANIZATION_PARAM, organizationId]]),
  ];

  return `${route}?${new URLSearchParams(entries).toString()}`;
}
