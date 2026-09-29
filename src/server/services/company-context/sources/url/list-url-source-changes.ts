import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import {
  COMPANY_CONTEXT_FETCH_USER_AGENT,
  COMPANY_SOURCE_MAX_CHANGES_PER_PAGE,
  URL_SOURCE_ACCEPTED_CONTENT_TYPES,
  URL_SOURCE_FETCHES_PER_PAGE,
  URL_SOURCE_FETCH_DELAY_MS,
  URL_SOURCE_HTML_CONTENT_TYPES,
  URL_SOURCE_MAX_CRAWL_DELAY_MS,
  URL_SOURCE_MIN_TEXT_CHARS,
  URL_SOURCE_PASS_MAX_AGE_MS,
} from "@/lib/constants/company-context";
import { UrlSourceMode } from "@/lib/enums/company-context";
import { ValidationError } from "@/lib/errors/common";
import {
  CompanySourceRateLimitedError,
  UrlSourceDisallowedByRobotsError,
} from "@/lib/errors/company-context";
import {
  PublicFetchContentTypeError,
  PublicFetchHttpError,
  PublicFetchNetworkError,
  PublicFetchRedirectLimitError,
  PublicFetchTimeoutError,
  PublicFetchTooLargeError,
  PublicUrlBlockedError,
} from "@/lib/errors/public-fetch";
import { enqueueCrawlLinks } from "@/lib/helpers/company-context/enqueue-crawl-links";
import { formatUrlPageTitle } from "@/lib/helpers/company-context/format-url-page-title";
import { isAllowedByRobots } from "@/lib/helpers/company-context/is-allowed-by-robots";
import { normalizeSourceUrl } from "@/lib/helpers/company-context/normalize-source-url";
import { settleUrlCrawlPass } from "@/lib/helpers/company-context/settle-url-crawl-pass";
import { toSha256Hex } from "@/lib/helpers/common/to-sha256-hex";
import {
  type UrlCompanySourceConfig,
  type UrlCrawlPass,
  type UrlFrontierEntry,
  type UrlPageValidators,
  type UrlSourceCursor,
  urlCompanySourceConfigSchema,
  urlSourceCursorSchema,
} from "@/lib/schemas";
import type { PublicFetchResponse } from "@/lib/types/public-fetch";
import type {
  ListSourceChangesInput,
  SourceChangePage,
  SourceDocumentRef,
} from "@/lib/types/company-context";
import { fetchPublicUrl } from "@/server/lib/network/fetch-public-url";
import {
  decodeFetchedPage,
  extractReadableHtml,
  readHtmlPageFacts,
} from "@/server/services/company-context/helpers";
import { collectSitemapUrls } from "@/server/services/company-context/sources/url/collect-sitemap-urls";
import { fetchRobotsPolicy } from "@/server/services/company-context/sources/url/fetch-robots-policy";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StartCrawlPassInput = {
  config: UrlCompanySourceConfig;
  now: Date;
};

type CrawlEntryInput = {
  entry: UrlFrontierEntry;
  pass: UrlCrawlPass;
  config: UrlCompanySourceConfig;
  cursor: UrlSourceCursor;
  now: Date;
};

type ReadPageResponseInput = CrawlEntryInput & {
  response: PublicFetchResponse;
  body: Uint8Array;
};

/** The pass after one frontier entry, and the ref it emits, if any. */
type CrawlEntryResult = {
  pass: UrlCrawlPass;
  upsert: SourceDocumentRef | null;
};

type ObservePageInput = {
  pass: UrlCrawlPass;
  externalId: string;
  validators: UrlPageValidators;
  upsert: SourceDocumentRef | null;
};

type SettleListingInput = {
  cursor: UrlSourceCursor;
  pass: UrlCrawlPass;
  upserts: SourceDocumentRef[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const HTTP_SERVER_ERROR_MIN = 500;

// Refusals that say the page is gone or not ours to read, so it goes unobserved.
const UNREADABLE_PAGE_ERRORS = [
  PublicUrlBlockedError,
  PublicFetchHttpError,
  PublicFetchContentTypeError,
  PublicFetchTooLargeError,
  PublicFetchRedirectLimitError,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toFreshCursor(): UrlSourceCursor {
  return { version: 1, pass: null, known: {}, missingOnce: [] };
}

function isPassExpired(pass: UrlCrawlPass, now: Date): boolean {
  return now.getTime() - Date.parse(pass.startedAt) > URL_SOURCE_PASS_MAX_AGE_MS;
}

function toRobotsPath(url: URL): string {
  return `${url.pathname}${url.search}`;
}

async function startCrawlPass({ config, now }: StartCrawlPassInput): Promise<UrlCrawlPass> {
  const seedUrl = new URL(config.url);
  const robots = await fetchRobotsPolicy({ origin: seedUrl.origin });
  if (!isAllowedByRobots({ policy: robots, path: toRobotsPath(seedUrl) })) {
    throw new UrlSourceDisallowedByRobotsError();
  }
  const seedEntry: UrlFrontierEntry = { url: config.url, depth: 0 };
  const pass: UrlCrawlPass = {
    startedAt: now.toISOString(),
    origin: seedUrl.origin,
    robots,
    frontier: [seedEntry],
    visited: [config.url],
    observed: {},
    retained: [],
  };
  if (config.mode === UrlSourceMode.Page) return pass;
  return enqueueCrawlLinks({
    pass,
    config,
    from: seedEntry,
    links: await collectSitemapUrls({ origin: seedUrl.origin, robots }),
  });
}

// A 304 has no body, so only a page whose links the crawl won't follow may be
// fetched conditionally; an interior page must be read in full to find its links.
function buildConditionalHeaders(
  validators: UrlPageValidators | undefined,
): Record<string, string> {
  return {
    ...(validators?.etag ? { "If-None-Match": validators.etag } : {}),
    ...(validators?.lastModified ? { "If-Modified-Since": validators.lastModified } : {}),
  };
}

// The first ref for an externalId wins, so a page reached twice (a redirect, a
// shared canonical) never appears twice in one listing.
function observePage({ pass, externalId, validators, upsert }: ObservePageInput): CrawlEntryResult {
  if (Object.hasOwn(pass.observed, externalId)) return { pass, upsert: null };
  return { pass: { ...pass, observed: { ...pass.observed, [externalId]: validators } }, upsert };
}

// Redirects are followed wherever they lead, so the seed's final origin becomes the
// crawl's origin, with that origin's robots.txt; anything queued for the old one is dropped.
async function adoptSeedOrigin(pass: UrlCrawlPass, finalUrl: URL): Promise<UrlCrawlPass> {
  if (finalUrl.origin === pass.origin) return pass;
  const robots = await fetchRobotsPolicy({ origin: finalUrl.origin });
  if (!isAllowedByRobots({ policy: robots, path: toRobotsPath(finalUrl) })) {
    throw new UrlSourceDisallowedByRobotsError();
  }
  return {
    ...pass,
    origin: finalUrl.origin,
    robots,
    frontier: pass.frontier.filter((entry) => new URL(entry.url).origin === finalUrl.origin),
  };
}

async function readHtmlPage({
  entry,
  pass,
  config,
  cursor,
  now,
  response,
  body,
}: ReadPageResponseInput): Promise<CrawlEntryResult> {
  const finalUrl = response.finalUrl.href;
  const html = decodeFetchedPage({ bytes: body, headerCharset: response.charset });
  const facts = readHtmlPageFacts({ html, finalUrl });
  const readable = extractReadableHtml({ html, finalUrl });
  const canonicalUrl = facts.canonicalUrl === null ? null : normalizeSourceUrl(facts.canonicalUrl);
  const externalId =
    canonicalUrl !== null && new URL(canonicalUrl).origin === pass.origin
      ? canonicalUrl
      : (normalizeSourceUrl(response.finalUrl) ?? entry.url);

  const fingerprint = await toSha256Hex(readable.text);
  const previous = cursor.known[externalId];
  const changedAt = previous?.fingerprint === fingerprint ? previous.changedAt : now.toISOString();
  // The seed is always emitted, so an unreadable one fails visibly as a document.
  const isEmitted = readable.text.length >= URL_SOURCE_MIN_TEXT_CHARS || entry.depth === 0;

  return observePage({
    pass: enqueueCrawlLinks({ pass, config, from: entry, links: facts.links }),
    externalId,
    validators: {
      etag: response.headers.get("etag"),
      lastModified: response.headers.get("last-modified"),
      fingerprint,
      changedAt,
    },
    upsert: isEmitted
      ? {
          externalId,
          sourceUpdatedAt: new Date(changedAt),
          title: readable.title ?? facts.fallbackTitle ?? formatUrlPageTitle(externalId),
          uri: externalId,
        }
      : null,
  });
}

function readFilePage({
  entry,
  pass,
  cursor,
  now,
  response,
  body,
}: ReadPageResponseInput): CrawlEntryResult {
  const externalId = normalizeSourceUrl(response.finalUrl) ?? entry.url;
  const fingerprint = createHash("sha256").update(body).digest("hex");
  const previous = cursor.known[externalId];
  const changedAt = previous?.fingerprint === fingerprint ? previous.changedAt : now.toISOString();
  return observePage({
    pass,
    externalId,
    validators: {
      etag: response.headers.get("etag"),
      lastModified: response.headers.get("last-modified"),
      fingerprint,
      changedAt,
    },
    upsert: {
      externalId,
      sourceUpdatedAt: new Date(changedAt),
      title: formatUrlPageTitle(externalId),
      uri: externalId,
    },
  });
}

// A transient failure keeps the page for this pass; a refusal leaves it unobserved,
// so it is tombstoned after two passes. The seed has no such fallback: it rethrows.
function settleFailedEntry(input: CrawlEntryInput, error: unknown): CrawlEntryResult {
  if (error instanceof PublicFetchHttpError && error.retryAt !== null) {
    throw new CompanySourceRateLimitedError(error.retryAt);
  }
  if (input.entry.depth === 0) throw error;
  const isTransient =
    error instanceof PublicFetchTimeoutError ||
    error instanceof PublicFetchNetworkError ||
    (error instanceof PublicFetchHttpError && error.status >= HTTP_SERVER_ERROR_MIN);
  if (isTransient) {
    return {
      pass: { ...input.pass, retained: [...input.pass.retained, input.entry.url] },
      upsert: null,
    };
  }
  if (UNREADABLE_PAGE_ERRORS.some((ErrorClass) => error instanceof ErrorClass)) {
    return { pass: input.pass, upsert: null };
  }
  throw error;
}

async function crawlEntry(input: CrawlEntryInput): Promise<CrawlEntryResult> {
  const { entry, config, cursor } = input;
  const isLeaf = entry.depth >= config.maxDepth;
  const previous = cursor.known[entry.url];

  let response: PublicFetchResponse;
  try {
    response = await fetchPublicUrl({
      url: new URL(entry.url),
      userAgent: COMPANY_CONTEXT_FETCH_USER_AGENT,
      headers: isLeaf ? buildConditionalHeaders(previous) : {},
      acceptContentTypes: URL_SOURCE_ACCEPTED_CONTENT_TYPES,
    });
  } catch (error) {
    return settleFailedEntry(input, error);
  }

  if (response.body === null) {
    return previous === undefined
      ? { pass: input.pass, upsert: null }
      : observePage({
          pass: input.pass,
          externalId: entry.url,
          validators: previous,
          upsert: { externalId: entry.url, sourceUpdatedAt: new Date(previous.changedAt) },
        });
  }

  const isSeed = entry.depth === 0;
  if (!isSeed && response.finalUrl.origin !== input.pass.origin) {
    return { pass: input.pass, upsert: null };
  }
  const pass = isSeed ? await adoptSeedOrigin(input.pass, response.finalUrl) : input.pass;
  const pageInput: ReadPageResponseInput = { ...input, pass, response, body: response.body };
  return response.contentType !== null &&
    URL_SOURCE_HTML_CONTENT_TYPES.includes(response.contentType)
    ? readHtmlPage(pageInput)
    : readFilePage(pageInput);
}

// Deletions past what one page may hold go back to "missing once", so the next pass
// deletes them if they are still gone.
function settleListing({ cursor, pass, upserts }: SettleListingInput): SourceChangePage {
  const settlement = settleUrlCrawlPass({ cursor, pass });
  const deletionBudget = COMPANY_SOURCE_MAX_CHANGES_PER_PAGE - upserts.length;
  const deferred = settlement.deletions.slice(deletionBudget);
  const nextCursor: UrlSourceCursor =
    deferred.length === 0
      ? settlement.cursor
      : {
          ...settlement.cursor,
          known: {
            ...settlement.cursor.known,
            ...Object.fromEntries(
              deferred.flatMap((externalId) => {
                const validators = cursor.known[externalId];
                return validators === undefined ? [] : [[externalId, validators]];
              }),
            ),
          },
          missingOnce: [...settlement.cursor.missingOnce, ...deferred],
        };
  return {
    upserts,
    deletions: settlement.deletions.slice(0, deletionBudget),
    nextCursor,
    hasMore: false,
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Nothing here is persisted: the engine writes the returned cursor last, so a throw
// leaves the previous cursor and the next run repeats this page's fetches.
/** One bounded slice of a URL source's crawl: up to URL_SOURCE_FETCHES_PER_PAGE fetches. */
export async function listUrlSourceChanges({
  source,
  cursor: storedCursor,
}: ListSourceChangesInput): Promise<SourceChangePage> {
  const parsedConfig = urlCompanySourceConfigSchema.safeParse(source.config);
  if (!parsedConfig.success) throw new ValidationError("This URL source's settings are invalid");
  const config = parsedConfig.data;
  const parsedCursor = urlSourceCursorSchema.safeParse(storedCursor);
  const cursor = parsedCursor.success ? parsedCursor.data : toFreshCursor();
  const now = new Date();

  let pass =
    cursor.pass === null || isPassExpired(cursor.pass, now)
      ? await startCrawlPass({ config, now })
      : cursor.pass;
  let upserts: SourceDocumentRef[] = [];
  const fetchDelayMs = Math.max(
    URL_SOURCE_FETCH_DELAY_MS,
    Math.min(pass.robots.crawlDelayMs ?? 0, URL_SOURCE_MAX_CRAWL_DELAY_MS),
  );

  for (let fetchCount = 0; fetchCount < URL_SOURCE_FETCHES_PER_PAGE; fetchCount += 1) {
    const [entry, ...rest] = pass.frontier;
    if (entry === undefined) break;
    if (fetchCount > 0) await sleep(fetchDelayMs);
    const result = await crawlEntry({
      entry,
      pass: { ...pass, frontier: rest },
      config,
      cursor,
      now,
    });
    pass = result.pass;
    upserts = result.upsert === null ? upserts : [...upserts, result.upsert];
  }

  if (pass.frontier.length > 0) {
    return { upserts, deletions: [], nextCursor: { ...cursor, pass }, hasMore: true };
  }
  return settleListing({ cursor, pass, upserts });
}
