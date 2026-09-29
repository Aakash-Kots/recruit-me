import { URL_SOURCE_SKIPPED_EXTENSIONS } from "@/lib/constants/company-context";
import { isAllowedByRobots } from "@/lib/helpers/company-context/is-allowed-by-robots";
import { normalizeSourceUrl } from "@/lib/helpers/company-context/normalize-source-url";
import type { UrlCompanySourceConfig, UrlCrawlPass, UrlFrontierEntry } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EnqueueCrawlLinksInput = {
  pass: UrlCrawlPass;
  config: UrlCompanySourceConfig;
  /** The page the links were found on. */
  from: UrlFrontierEntry;
  /** Absolute URLs, in document order. */
  links: readonly string[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function hasSkippedExtension(pathname: string): boolean {
  const lastSegment = pathname.split("/").at(-1) ?? "";
  const extensionIndex = lastSegment.lastIndexOf(".");
  return (
    extensionIndex > 0 &&
    URL_SOURCE_SKIPPED_EXTENSIONS.includes(lastSegment.slice(extensionIndex + 1).toLowerCase())
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The page budget counts every URL queued this pass, so a crawl never fetches more than
// maxPages however many links it finds.
/** Queue a page's links that the crawl's depth, scope, robots and page budget allow. */
export function enqueueCrawlLinks({
  pass,
  config,
  from,
  links,
}: EnqueueCrawlLinksInput): UrlCrawlPass {
  const depth = from.depth + 1;
  if (depth > config.maxDepth) return pass;

  const acceptedUrls = links.reduce<readonly string[]>((accepted, link) => {
    if (pass.visited.length + accepted.length >= config.maxPages) return accepted;
    const normalized = normalizeSourceUrl(link);
    if (normalized === null) return accepted;
    if (pass.visited.includes(normalized) || accepted.includes(normalized)) return accepted;

    const url = new URL(normalized);
    const isInScope =
      url.origin === pass.origin &&
      (config.includePathPrefix === null || url.pathname.startsWith(config.includePathPrefix)) &&
      !hasSkippedExtension(url.pathname) &&
      isAllowedByRobots({ policy: pass.robots, path: `${url.pathname}${url.search}` });
    return isInScope ? [...accepted, normalized] : accepted;
  }, []);

  return {
    ...pass,
    frontier: [...pass.frontier, ...acceptedUrls.map((url) => ({ url, depth }))],
    visited: [...pass.visited, ...acceptedUrls],
  };
}
