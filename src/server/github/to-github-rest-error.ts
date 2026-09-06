import {
  GithubRateLimitError,
  GithubResourceNotFoundError,
  GithubRestError,
  GithubTokenInvalidError,
  GithubTransientError,
} from "@/lib/errors/github";
import { resolveGithubRateLimitReset } from "@/lib/helpers/github/resolve-rate-limit-reset";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function isRateLimited(headers: unknown): boolean {
  if (typeof headers !== "object" || headers === null) return false;
  const remaining = Reflect.get(headers, "x-ratelimit-remaining");
  const retryAfter = Reflect.get(headers, "retry-after");
  return remaining === "0" || remaining === 0 || retryAfter !== undefined;
}

// Duck-typed on `status` rather than instanceof RequestError: that class is a
// transitive of @octokit/rest, and importing a transitive is a future breakage.
/** Translate a thrown REST failure into the domain error its status means. */
export function toGithubRestError(error: unknown): Error {
  const status = error instanceof Error ? Reflect.get(error, "status") : null;
  if (typeof status !== "number") {
    return new GithubTransientError(
      error instanceof Error ? error.message : "GitHub REST request failed",
    );
  }

  const headers = Reflect.get(
    Reflect.get(error as object, "response") ?? {},
    "headers",
  );
  const message =
    error instanceof Error ? error.message : `GitHub returned ${status}`;

  if (status === 401) return new GithubTokenInvalidError(message);
  if (status === 404) return new GithubResourceNotFoundError(message);
  if ((status === 403 || status === 429) && isRateLimited(headers)) {
    return new GithubRateLimitError(resolveGithubRateLimitReset(headers));
  }
  if (status >= 500) return new GithubTransientError(message);
  // A plain 403 lands here: it is a permission the installation was not granted,
  // which no retry and no backoff will change.
  return new GithubRestError(message);
}
