import { afterEach, describe, expect, test, vi } from "vitest";
import { GITHUB_RATE_LIMIT_FALLBACK_WAIT_MS } from "@/lib/constants/github";
import { resolveGithubRateLimitReset } from "@/lib/helpers/github/resolve-rate-limit-reset";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RESET_EPOCH_SECONDS = 1_800_000_000;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

afterEach(() => {
  vi.useRealTimers();
});

describe("resolveGithubRateLimitReset", () => {
  test("a plain header map is read, which is the REST client's shape", () => {
    const resetAt = resolveGithubRateLimitReset({
      "x-ratelimit-reset": String(RESET_EPOCH_SECONDS),
    });

    expect(resetAt.getTime()).toBe(RESET_EPOCH_SECONDS * 1_000);
  });

  // Reflect.get returns undefined on a Headers instance, so without the
  // instanceof branch every real reset time would degrade to the fallback.
  test("a Headers instance is read too, not silently missed", () => {
    const headers = new Headers({
      "x-ratelimit-reset": String(RESET_EPOCH_SECONDS),
    });

    const resetAt = resolveGithubRateLimitReset(headers);

    expect(resetAt.getTime()).toBe(RESET_EPOCH_SECONDS * 1_000);
  });

  test("retry-after is used when no reset epoch is present", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

    const resetAt = resolveGithubRateLimitReset({ "retry-after": "30" });

    expect(resetAt.getTime()).toBe(Date.now() + 30_000);
  });

  test("retry-after on a Headers instance is used too", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

    const resetAt = resolveGithubRateLimitReset(
      new Headers({ "retry-after": "45" }),
    );

    expect(resetAt.getTime()).toBe(Date.now() + 45_000);
  });

  test("headers that say nothing fall back to the fixed wait", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

    expect(resolveGithubRateLimitReset({}).getTime()).toBe(
      Date.now() + GITHUB_RATE_LIMIT_FALLBACK_WAIT_MS,
    );
  });

  test("absent headers fall back rather than throwing", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

    expect(resolveGithubRateLimitReset(undefined).getTime()).toBe(
      Date.now() + GITHUB_RATE_LIMIT_FALLBACK_WAIT_MS,
    );
    expect(resolveGithubRateLimitReset(null).getTime()).toBe(
      Date.now() + GITHUB_RATE_LIMIT_FALLBACK_WAIT_MS,
    );
  });

  test("a non-numeric reset is ignored in favour of the fallback", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

    expect(
      resolveGithubRateLimitReset({ "x-ratelimit-reset": "soon" }).getTime(),
    ).toBe(Date.now() + GITHUB_RATE_LIMIT_FALLBACK_WAIT_MS);
  });
});
