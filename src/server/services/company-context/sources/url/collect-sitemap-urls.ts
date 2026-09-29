import { setTimeout as sleep } from "node:timers/promises";
import {
  COMPANY_CONTEXT_FETCH_USER_AGENT,
  URL_SOURCE_FETCH_DELAY_MS,
  URL_SOURCE_MAX_SITEMAP_FETCHES,
  URL_SOURCE_SITEMAP_CONTENT_TYPES,
} from "@/lib/constants/company-context";
import { AppError } from "@/lib/errors/common";
import type { RobotsPolicy } from "@/lib/schemas";
import type { ParsedSitemap, SitemapEntry } from "@/lib/types/company-context";
import { fetchPublicUrl } from "@/server/lib/network/fetch-public-url";
import { decodeFetchedPage, parseSitemapXml } from "@/server/services/company-context/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CollectSitemapUrlsInput = {
  /** e.g. "https://acme.com". */
  origin: string;
  robots: RobotsPolicy;
};

type SitemapWalk = {
  queue: string[];
  entries: SitemapEntry[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_SITEMAP: ParsedSitemap = { entries: [], childSitemapUrls: [] };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A missing, blocked or malformed sitemap only means the crawl finds pages by links.
async function readSitemap(url: string): Promise<ParsedSitemap> {
  try {
    const response = await fetchPublicUrl({
      url: new URL(url),
      userAgent: COMPANY_CONTEXT_FETCH_USER_AGENT,
      acceptContentTypes: URL_SOURCE_SITEMAP_CONTENT_TYPES,
    });
    if (response.body === null) return EMPTY_SITEMAP;
    return parseSitemapXml(
      decodeFetchedPage({ bytes: response.body, headerCharset: response.charset }),
    );
  } catch (error) {
    if (error instanceof AppError) return EMPTY_SITEMAP;
    throw error;
  }
}

function countPathSegments(url: string): number {
  return new URL(url).pathname.split("/").filter((segment) => segment !== "").length;
}

// Shallow pages first, since they are usually the hubs; newest first within a depth.
function compareSitemapEntries(left: SitemapEntry, right: SitemapEntry): number {
  const depthDifference = countPathSegments(left.url) - countPathSegments(right.url);
  if (depthDifference !== 0) return depthDifference;
  return (right.lastModified?.getTime() ?? 0) - (left.lastModified?.getTime() ?? 0);
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** A site's sitemap page URLs, shallowest and newest first; empty when it has none. */
export async function collectSitemapUrls({
  origin,
  robots,
}: CollectSitemapUrlsInput): Promise<string[]> {
  const roots =
    robots.sitemaps.length > 0 ? robots.sitemaps : [new URL("/sitemap.xml", origin).href];
  let walk: SitemapWalk = {
    queue: roots.filter((url) => URL.canParse(url)),
    entries: [],
  };

  // The root sitemap plus up to URL_SOURCE_MAX_SITEMAP_FETCHES index children.
  for (let fetchCount = 0; fetchCount <= URL_SOURCE_MAX_SITEMAP_FETCHES; fetchCount += 1) {
    const [next, ...rest] = walk.queue;
    if (next === undefined) break;
    if (fetchCount > 0) await sleep(URL_SOURCE_FETCH_DELAY_MS);
    const sitemap = await readSitemap(next);
    walk = {
      queue: [...rest, ...sitemap.childSitemapUrls.filter((url) => URL.canParse(url))],
      entries: [...walk.entries, ...sitemap.entries.filter((entry) => URL.canParse(entry.url))],
    };
  }

  return walk.entries.toSorted(compareSitemapEntries).map((entry) => entry.url);
}
