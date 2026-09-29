import { describe, expect, test } from "vitest";
import { CompanyDocumentType, CompanySourceKind, UrlSourceMode } from "@/lib/enums/company-context";
import { enqueueCrawlLinks } from "@/lib/helpers/company-context/enqueue-crawl-links";
import { settleUrlCrawlPass } from "@/lib/helpers/company-context/settle-url-crawl-pass";
import type {
  UrlCompanySourceConfig,
  UrlCrawlPass,
  UrlPageValidators,
  UrlSourceCursor,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SEED = "https://acme.com/";

const CONFIG: UrlCompanySourceConfig = {
  kind: CompanySourceKind.Url,
  url: SEED,
  mode: UrlSourceMode.Crawl,
  maxDepth: 2,
  maxPages: 10,
  includePathPrefix: null,
  documentType: CompanyDocumentType.Other,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildPass(overrides: Partial<UrlCrawlPass> = {}): UrlCrawlPass {
  return {
    startedAt: "2026-09-28T00:00:00.000Z",
    origin: "https://acme.com",
    robots: { rules: [], crawlDelayMs: null, sitemaps: [] },
    frontier: [],
    visited: [SEED],
    observed: {},
    retained: [],
    ...overrides,
  };
}

function validators(fingerprint: string): UrlPageValidators {
  return { etag: null, lastModified: null, fingerprint, changedAt: "2026-09-27T00:00:00.000Z" };
}

function buildCursor(overrides: Partial<UrlSourceCursor> = {}): UrlSourceCursor {
  return { version: 1, pass: null, known: {}, missingOnce: [], ...overrides };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("enqueueCrawlLinks", () => {
  test("queues normalized same-origin links one level deeper", () => {
    const pass = enqueueCrawlLinks({
      pass: buildPass(),
      config: CONFIG,
      from: { url: SEED, depth: 0 },
      links: ["https://ACME.com/about#team", "https://acme.com/blog?utm_source=x"],
    });
    expect(pass.frontier).toEqual([
      { url: "https://acme.com/about", depth: 1 },
      { url: "https://acme.com/blog", depth: 1 },
    ]);
    expect(pass.visited).toEqual([SEED, "https://acme.com/about", "https://acme.com/blog"]);
  });

  test("does not mutate the pass it was given", () => {
    const original = buildPass();
    enqueueCrawlLinks({
      pass: original,
      config: CONFIG,
      from: { url: SEED, depth: 0 },
      links: ["https://acme.com/about"],
    });
    expect(original).toEqual(buildPass());
  });

  test("stops at the depth limit", () => {
    const pass = buildPass();
    expect(
      enqueueCrawlLinks({
        pass,
        config: CONFIG,
        from: { url: "https://acme.com/deep", depth: 2 },
        links: ["https://acme.com/deeper"],
      }),
    ).toBe(pass);
  });

  test("skips other origins, visited URLs, duplicates, assets and non-http links", () => {
    const pass = enqueueCrawlLinks({
      pass: buildPass({ visited: [SEED, "https://acme.com/seen"] }),
      config: CONFIG,
      from: { url: SEED, depth: 0 },
      links: [
        "https://other.com/page",
        "http://acme.com/insecure",
        "https://blog.acme.com/post",
        "https://acme.com/seen",
        "https://acme.com/new",
        "https://acme.com/new#again",
        "https://acme.com/logo.PNG",
        "https://acme.com/app.js",
        "mailto:hello@acme.com",
      ],
    });
    expect(pass.frontier.map((entry) => entry.url)).toEqual(["https://acme.com/new"]);
  });

  test("keeps to the path prefix", () => {
    const pass = enqueueCrawlLinks({
      pass: buildPass(),
      config: { ...CONFIG, includePathPrefix: "/blog/" },
      from: { url: "https://acme.com/blog/", depth: 0 },
      links: ["https://acme.com/blog/post", "https://acme.com/pricing"],
    });
    expect(pass.frontier.map((entry) => entry.url)).toEqual(["https://acme.com/blog/post"]);
  });

  test("honours robots rules", () => {
    const pass = enqueueCrawlLinks({
      pass: buildPass({
        robots: {
          rules: [{ isAllow: false, pattern: "/admin" }],
          crawlDelayMs: null,
          sitemaps: [],
        },
      }),
      config: CONFIG,
      from: { url: SEED, depth: 0 },
      links: ["https://acme.com/admin/users", "https://acme.com/team"],
    });
    expect(pass.frontier.map((entry) => entry.url)).toEqual(["https://acme.com/team"]);
  });

  test("never queues past the page budget", () => {
    const pass = enqueueCrawlLinks({
      pass: buildPass(),
      config: { ...CONFIG, maxPages: 3 },
      from: { url: SEED, depth: 0 },
      links: ["https://acme.com/a", "https://acme.com/b", "https://acme.com/c"],
    });
    expect(pass.visited).toEqual([SEED, "https://acme.com/a", "https://acme.com/b"]);
  });
});

describe("settleUrlCrawlPass", () => {
  test("keeps everything observed and deletes nothing on a first pass", () => {
    const observed = { [SEED]: validators("f1"), "https://acme.com/a": validators("f2") };
    expect(settleUrlCrawlPass({ cursor: buildCursor(), pass: buildPass({ observed }) })).toEqual({
      deletions: [],
      cursor: { version: 1, pass: null, known: observed, missingOnce: [] },
    });
  });

  test("marks a page missing once before deleting it", () => {
    const cursor = buildCursor({
      known: { [SEED]: validators("f1"), "https://acme.com/gone": validators("f2") },
    });
    const settlement = settleUrlCrawlPass({
      cursor,
      pass: buildPass({ observed: { [SEED]: validators("f1") } }),
    });
    expect(settlement.deletions).toEqual([]);
    expect(settlement.cursor.missingOnce).toEqual(["https://acme.com/gone"]);
    expect(settlement.cursor.known["https://acme.com/gone"]).toEqual(validators("f2"));
  });

  test("deletes a page missing from two passes in a row", () => {
    const cursor = buildCursor({
      known: { [SEED]: validators("f1"), "https://acme.com/gone": validators("f2") },
      missingOnce: ["https://acme.com/gone"],
    });
    const settlement = settleUrlCrawlPass({
      cursor,
      pass: buildPass({ observed: { [SEED]: validators("f1") } }),
    });
    expect(settlement.deletions).toEqual(["https://acme.com/gone"]);
    expect(settlement.cursor).toEqual({
      version: 1,
      pass: null,
      known: { [SEED]: validators("f1") },
      missingOnce: [],
    });
  });

  test("clears the mark when a missing page comes back", () => {
    const cursor = buildCursor({
      known: { "https://acme.com/back": validators("old") },
      missingOnce: ["https://acme.com/back"],
    });
    const settlement = settleUrlCrawlPass({
      cursor,
      pass: buildPass({ observed: { "https://acme.com/back": validators("new") } }),
    });
    expect(settlement.deletions).toEqual([]);
    expect(settlement.cursor.missingOnce).toEqual([]);
    expect(settlement.cursor.known["https://acme.com/back"]).toEqual(validators("new"));
  });

  test("never counts a transient failure as missing", () => {
    const cursor = buildCursor({
      known: { "https://acme.com/flaky": validators("f1") },
      missingOnce: ["https://acme.com/flaky"],
    });
    const settlement = settleUrlCrawlPass({
      cursor,
      pass: buildPass({ retained: ["https://acme.com/flaky"] }),
    });
    expect(settlement.deletions).toEqual([]);
    expect(settlement.cursor.missingOnce).toEqual([]);
    expect(settlement.cursor.known["https://acme.com/flaky"]).toEqual(validators("f1"));
  });
});
