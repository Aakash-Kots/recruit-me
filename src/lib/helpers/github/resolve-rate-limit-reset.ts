import { GITHUB_RATE_LIMIT_FALLBACK_WAIT_MS } from "@/lib/constants/github";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Headers as either client hands them over: a Headers instance or a plain map. */
type GithubHeaderSource = Headers | Record<string, unknown> | null | undefined;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Reflect.get returns undefined on a Headers instance — its values live behind
// .get() — so branching on the shape is what keeps a real reset time from
// silently degrading into the fallback wait.
function readHeader(headers: GithubHeaderSource, name: string): string | null {
  if (headers instanceof Headers) return headers.get(name);
  if (typeof headers !== "object" || headers === null) return null;
  const value = Reflect.get(headers, name);
  return typeof value === "string" ? value : null;
}

/** When a rate-limited GitHub response says the budget refills. */
export function resolveGithubRateLimitReset(headers: GithubHeaderSource): Date {
  const reset = readHeader(headers, "x-ratelimit-reset");
  if (reset !== null && Number.isFinite(Number(reset))) {
    return new Date(Number(reset) * 1_000);
  }

  const retryAfter = readHeader(headers, "retry-after");
  if (retryAfter !== null && Number.isFinite(Number(retryAfter))) {
    return new Date(Date.now() + Number(retryAfter) * 1_000);
  }

  return new Date(Date.now() + GITHUB_RATE_LIMIT_FALLBACK_WAIT_MS);
}
