import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  CompanyDocumentType,
  CompanySourceKind,
  CompanySourceStatus,
  UrlSourceMode,
} from "@/lib/enums/company-context";
import {
  CompanySourceRateLimitedError,
  UrlSourceDisallowedByRobotsError,
} from "@/lib/errors/company-context";
import { PublicFetchHttpError } from "@/lib/errors/public-fetch";
import type {
  RobotsPolicy,
  SourceSyncCursor,
  UrlCompanySourceConfig,
  UrlSourceCursor,
} from "@/lib/schemas";
import type { CompanySourceRecord } from "@/lib/types/company-context";
import type { PublicFetchResponse } from "@/lib/types/public-fetch";
import { listUrlSourceChanges } from "@/server/services/company-context/sources/url/list-url-source-changes";

const { fetchPublicUrlMock, fetchRobotsPolicyMock, collectSitemapUrlsMock } = vi.hoisted(() => ({
  fetchPublicUrlMock: vi.fn(),
  fetchRobotsPolicyMock: vi.fn(),
  collectSitemapUrlsMock: vi.fn(),
}));

vi.mock("node:timers/promises", () => ({ setTimeout: async () => undefined }));
vi.mock("@/server/lib/network/fetch-public-url", () => ({ fetchPublicUrl: fetchPublicUrlMock }));
vi.mock("@/server/services/company-context/sources/url/fetch-robots-policy", () => ({
  fetchRobotsPolicy: fetchRobotsPolicyMock,
}));
vi.mock("@/server/services/company-context/sources/url/collect-sitemap-urls", () => ({
  collectSitemapUrls: collectSitemapUrlsMock,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type HtmlPageInput = {
  title: string;
  paragraph: string;
  links?: string[];
};

type ListInput = {
  config: UrlCompanySourceConfig;
  cursor: SourceSyncCursor | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SEED_URL = "https://acme.com/";
const PAGE_A_URL = "https://acme.com/a";
const PAGE_B_URL = "https://acme.com/b";
const EARLIER_CHANGE = "2026-01-01T00:00:00.000Z";

const LONG_PARAGRAPH =
  "Acme builds payment infrastructure for small merchants. Our engineers own their services end to end, " +
  "write design docs before large changes, review every pull request within a day, and keep the on-call " +
  "rotation humane with runbooks and blameless reviews after every incident we have.";

const OPEN_ROBOTS: RobotsPolicy = { rules: [], crawlDelayMs: null, sitemaps: [] };

const PAGE_CONFIG: UrlCompanySourceConfig = {
  kind: CompanySourceKind.Url,
  url: SEED_URL,
  mode: UrlSourceMode.Page,
  maxDepth: 0,
  maxPages: 1,
  includePathPrefix: null,
  documentType: CompanyDocumentType.Page,
};

const CRAWL_CONFIG: UrlCompanySourceConfig = {
  ...PAGE_CONFIG,
  mode: UrlSourceMode.Crawl,
  maxDepth: 1,
  maxPages: 10,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toHtml({ title, paragraph, links = [] }: HtmlPageInput): string {
  const anchors = links.map((link) => `<a href="${link}">${link}</a>`).join(" ");
  return `<!doctype html><html><head><title>${title}</title></head><body><article><h1>${title}</h1><p>${paragraph}</p><p>${paragraph}</p><nav>${anchors}</nav></article></body></html>`;
}

function toHtmlResponse(url: string, html: string): PublicFetchResponse {
  return {
    status: 200,
    finalUrl: new URL(url),
    headers: new Headers({ etag: `"${url}"` }),
    contentType: "text/html",
    charset: "utf-8",
    body: new TextEncoder().encode(html),
  };
}

function toNotModifiedResponse(url: string): PublicFetchResponse {
  return {
    status: 304,
    finalUrl: new URL(url),
    headers: new Headers(),
    contentType: null,
    charset: null,
    body: null,
  };
}

// Answers each fetched URL from a table; a thrown value is raised as the fetch's error.
function serveUrls(pages: Record<string, PublicFetchResponse | Error>) {
  fetchPublicUrlMock.mockImplementation(async ({ url }: { url: URL }) => {
    const page = pages[url.href];
    if (page === undefined) throw new PublicFetchHttpError(404, null);
    if (page instanceof Error) throw page;
    return page;
  });
}

function listChanges({ config, cursor }: ListInput) {
  const source: CompanySourceRecord = {
    id: "src_1",
    organizationId: "org_1",
    kind: CompanySourceKind.Url,
    config,
    syncCursor: cursor,
    status: CompanySourceStatus.Syncing,
  };
  return listUrlSourceChanges({ source, cursor, getAccessToken: null });
}

function toKnownCursor(known: UrlSourceCursor["known"]): UrlSourceCursor {
  return { version: 1, pass: null, known, missingOnce: [] };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listUrlSourceChanges", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchRobotsPolicyMock.mockResolvedValue(OPEN_ROBOTS);
    collectSitemapUrlsMock.mockResolvedValue([]);
  });

  test("reads just the seed in page mode and remembers it", async () => {
    serveUrls({
      [SEED_URL]: toHtmlResponse(
        SEED_URL,
        toHtml({ title: "Acme", paragraph: LONG_PARAGRAPH, links: [PAGE_A_URL] }),
      ),
    });

    const page = await listChanges({ config: PAGE_CONFIG, cursor: null });

    expect(fetchPublicUrlMock).toHaveBeenCalledTimes(1);
    expect(collectSitemapUrlsMock).not.toHaveBeenCalled();
    expect(page.upserts).toEqual([
      expect.objectContaining({ externalId: SEED_URL, title: "Acme", uri: SEED_URL }),
    ]);
    expect(page.hasMore).toBe(false);
    expect(Object.keys((page.nextCursor as UrlSourceCursor).known)).toEqual([SEED_URL]);
  });

  test("keeps a page's change date when a re-read finds the same text", async () => {
    serveUrls({
      [SEED_URL]: toHtmlResponse(SEED_URL, toHtml({ title: "Acme", paragraph: LONG_PARAGRAPH })),
    });

    const first = await listChanges({ config: PAGE_CONFIG, cursor: null });
    const second = await listChanges({ config: PAGE_CONFIG, cursor: first.nextCursor });

    expect(second.upserts[0]?.sourceUpdatedAt).toEqual(first.upserts[0]?.sourceUpdatedAt);
  });

  test("asks conditionally for a leaf and keeps its change date on a 304", async () => {
    serveUrls({ [SEED_URL]: toNotModifiedResponse(SEED_URL) });
    const cursor = toKnownCursor({
      [SEED_URL]: {
        etag: '"v1"',
        lastModified: null,
        fingerprint: "abc",
        changedAt: EARLIER_CHANGE,
      },
    });

    const page = await listChanges({ config: PAGE_CONFIG, cursor });

    expect(fetchPublicUrlMock).toHaveBeenCalledWith(
      expect.objectContaining({ headers: { "If-None-Match": '"v1"' } }),
    );
    expect(page.upserts).toEqual([
      { externalId: SEED_URL, sourceUpdatedAt: new Date(EARLIER_CHANGE) },
    ]);
  });

  test("crawls linked pages but lists a thin one only when it is the seed", async () => {
    serveUrls({
      [SEED_URL]: toHtmlResponse(
        SEED_URL,
        toHtml({ title: "Acme", paragraph: "Welcome.", links: [PAGE_A_URL, PAGE_B_URL] }),
      ),
      [PAGE_A_URL]: toHtmlResponse(
        PAGE_A_URL,
        toHtml({ title: "Engineering", paragraph: LONG_PARAGRAPH }),
      ),
      [PAGE_B_URL]: toHtmlResponse(
        PAGE_B_URL,
        toHtml({ title: "Contact", paragraph: "Email us." }),
      ),
    });

    const page = await listChanges({ config: CRAWL_CONFIG, cursor: null });

    expect(fetchPublicUrlMock).toHaveBeenCalledTimes(3);
    expect(page.upserts.map((ref) => ref.externalId)).toEqual([SEED_URL, PAGE_A_URL]);
  });

  test("keeps a page that failed with a server error instead of deleting it", async () => {
    serveUrls({
      [SEED_URL]: toHtmlResponse(
        SEED_URL,
        toHtml({ title: "Acme", paragraph: LONG_PARAGRAPH, links: [PAGE_A_URL] }),
      ),
      [PAGE_A_URL]: new PublicFetchHttpError(503, null),
    });
    const cursor: UrlSourceCursor = {
      ...toKnownCursor({
        [PAGE_A_URL]: {
          etag: null,
          lastModified: null,
          fingerprint: "abc",
          changedAt: EARLIER_CHANGE,
        },
      }),
      missingOnce: [PAGE_A_URL],
    };

    const page = await listChanges({ config: CRAWL_CONFIG, cursor });

    expect(page.deletions).toEqual([]);
    expect((page.nextCursor as UrlSourceCursor).known).toHaveProperty([PAGE_A_URL]);
  });

  test("stops the page when the site asks us to slow down", async () => {
    const retryAt = new Date("2026-09-28T12:00:00.000Z");
    serveUrls({
      [SEED_URL]: toHtmlResponse(
        SEED_URL,
        toHtml({ title: "Acme", paragraph: LONG_PARAGRAPH, links: [PAGE_A_URL] }),
      ),
      [PAGE_A_URL]: new PublicFetchHttpError(429, retryAt),
    });

    await expect(listChanges({ config: CRAWL_CONFIG, cursor: null })).rejects.toBeInstanceOf(
      CompanySourceRateLimitedError,
    );
  });

  test("refuses a seed that robots.txt disallows", async () => {
    fetchRobotsPolicyMock.mockResolvedValue({
      ...OPEN_ROBOTS,
      rules: [{ isAllow: false, pattern: "/" }],
    });

    await expect(listChanges({ config: PAGE_CONFIG, cursor: null })).rejects.toBeInstanceOf(
      UrlSourceDisallowedByRobotsError,
    );
    expect(fetchPublicUrlMock).not.toHaveBeenCalled();
  });

  test("starts a fresh pass when the stored cursor is malformed", async () => {
    serveUrls({
      [SEED_URL]: toHtmlResponse(SEED_URL, toHtml({ title: "Acme", paragraph: LONG_PARAGRAPH })),
    });

    const page = await listChanges({ config: PAGE_CONFIG, cursor: { version: 99 } });

    expect(fetchRobotsPolicyMock).toHaveBeenCalledWith({ origin: "https://acme.com" });
    expect(page.upserts.map((ref) => ref.externalId)).toEqual([SEED_URL]);
  });
});
