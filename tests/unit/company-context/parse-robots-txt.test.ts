import { describe, expect, test } from "vitest";
import { isAllowedByRobots } from "@/lib/helpers/company-context/is-allowed-by-robots";
import { parseRobotsTxt } from "@/lib/helpers/company-context/parse-robots-txt";
import type { RobotsPolicy } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TOKEN = "RecruitMeContextBot";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function policyOf(rules: RobotsPolicy["rules"]): RobotsPolicy {
  return { rules, crawlDelayMs: null, sitemaps: [] };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("parseRobotsTxt", () => {
  test("allows everything for an empty body", () => {
    expect(parseRobotsTxt({ body: "", userAgentToken: TOKEN })).toEqual({
      rules: [],
      crawlDelayMs: null,
      sitemaps: [],
    });
  });

  test("uses the * group when none names us", () => {
    const policy = parseRobotsTxt({
      body: "User-agent: Googlebot\nDisallow: /google\n\nUser-agent: *\nDisallow: /private\n",
      userAgentToken: TOKEN,
    });
    expect(policy.rules).toEqual([{ isAllow: false, pattern: "/private" }]);
  });

  test("prefers our named group over * and matches it case-insensitively", () => {
    const policy = parseRobotsTxt({
      body: "User-agent: *\nDisallow: /\n\nUser-agent: recruitmecontextbot\nAllow: /\nCrawl-delay: 2.5\n",
      userAgentToken: TOKEN,
    });
    expect(policy.rules).toEqual([{ isAllow: true, pattern: "/" }]);
    expect(policy.crawlDelayMs).toBe(2_500);
  });

  test("merges every group that names us", () => {
    const policy = parseRobotsTxt({
      body: `User-agent: ${TOKEN}\nDisallow: /a\n\nUser-agent: Other\nDisallow: /b\n\nUser-agent: ${TOKEN}\nDisallow: /c\n`,
      userAgentToken: TOKEN,
    });
    expect(policy.rules.map((rule) => rule.pattern)).toEqual(["/a", "/c"]);
  });

  test("shares one group between consecutive user-agent lines", () => {
    const policy = parseRobotsTxt({
      body: `User-agent: Other\nUser-agent: ${TOKEN}\nDisallow: /shared\n`,
      userAgentToken: TOKEN,
    });
    expect(policy.rules).toEqual([{ isAllow: false, pattern: "/shared" }]);
  });

  test("collects sitemaps from anywhere, ignores comments, unknown lines and empty rules", () => {
    const policy = parseRobotsTxt({
      body: "Sitemap: https://acme.com/sitemap.xml\n# comment\nUser-agent: * # everyone\nDisallow:\nNoindex: /x\nDisallow: /tmp # temp\r\nSitemap: https://acme.com/blog.xml\n",
      userAgentToken: TOKEN,
    });
    expect(policy).toEqual({
      rules: [{ isAllow: false, pattern: "/tmp" }],
      crawlDelayMs: null,
      sitemaps: ["https://acme.com/sitemap.xml", "https://acme.com/blog.xml"],
    });
  });

  test("ignores rules before any user-agent line", () => {
    expect(parseRobotsTxt({ body: "Disallow: /\n", userAgentToken: TOKEN }).rules).toEqual([]);
  });
});

describe("isAllowedByRobots", () => {
  test("allows a path no rule matches", () => {
    expect(isAllowedByRobots({ policy: policyOf([]), path: "/anything" })).toBe(true);
  });

  test("lets the longest match decide", () => {
    const policy = policyOf([
      { isAllow: false, pattern: "/blog" },
      { isAllow: true, pattern: "/blog/public" },
    ]);
    expect(isAllowedByRobots({ policy, path: "/blog/drafts" })).toBe(false);
    expect(isAllowedByRobots({ policy, path: "/blog/public/post" })).toBe(true);
  });

  test("lets Allow win a tie", () => {
    const policy = policyOf([
      { isAllow: false, pattern: "/page" },
      { isAllow: true, pattern: "/page" },
    ]);
    expect(isAllowedByRobots({ policy, path: "/page" })).toBe(true);
  });

  test("supports * wildcards and a $ end anchor", () => {
    const policy = policyOf([
      { isAllow: false, pattern: "/*.pdf$" },
      { isAllow: false, pattern: "/*/print" },
    ]);
    expect(isAllowedByRobots({ policy, path: "/docs/guide.pdf" })).toBe(false);
    expect(isAllowedByRobots({ policy, path: "/docs/guide.pdf?download=1" })).toBe(true);
    expect(isAllowedByRobots({ policy, path: "/post/print/1" })).toBe(false);
    expect(isAllowedByRobots({ policy, path: "/post" })).toBe(true);
  });

  test("matches the query as part of the path", () => {
    const policy = policyOf([{ isAllow: false, pattern: "/search?" }]);
    expect(isAllowedByRobots({ policy, path: "/search?q=x" })).toBe(false);
  });

  test("always allows robots.txt itself", () => {
    const policy = policyOf([{ isAllow: false, pattern: "/" }]);
    expect(isAllowedByRobots({ policy, path: "/robots.txt" })).toBe(true);
  });

  test("matches a hostile wildcard pattern without backtracking blow-up", () => {
    const policy = policyOf([{ isAllow: false, pattern: `/${"*a".repeat(30)}$` }]);
    const startedAt = performance.now();
    expect(isAllowedByRobots({ policy, path: `/${"a".repeat(5_000)}b` })).toBe(true);
    expect(performance.now() - startedAt).toBeLessThan(1_000);
  });
});
