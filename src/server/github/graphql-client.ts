import { graphql, GraphqlResponseError } from "@octokit/graphql";
import { GithubGraphqlErrorType } from "@/lib/enums/github";
import {
  GithubGraphqlError,
  GithubRateLimitError,
  GithubTokenInvalidError,
  GithubTransientError,
} from "@/lib/errors/github";
import type {
  GithubGraphqlPathError,
  GithubGraphqlResult,
  GithubRateLimitStatus,
} from "@/lib/types/github";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GithubGraphqlRequestInput = {
  query: string;
  variables: Record<string, unknown>;
  accessToken: string;
};

type GraphqlFieldError = {
  type?: string;
  message: string;
  path?: unknown;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A repository that went private or was deleted mid-sync fails only its own
// alias. Dropping the whole batch would lose four healthy repositories with it.
const SKIPPABLE_ERROR_TYPES = new Set<string>([
  GithubGraphqlErrorType.NotFound,
  GithubGraphqlErrorType.Forbidden,
]);

const FALLBACK_RATE_LIMIT_WAIT_MS = 60_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function readHeader(headers: unknown, name: string): string | null {
  if (typeof headers !== "object" || headers === null) return null;
  const value = Reflect.get(headers, name);
  return typeof value === "string" ? value : null;
}

function resolveResetAt(headers: unknown): Date {
  const reset = readHeader(headers, "x-ratelimit-reset");
  if (reset !== null) return new Date(Number(reset) * 1_000);

  const retryAfter = readHeader(headers, "retry-after");
  if (retryAfter !== null) {
    return new Date(Date.now() + Number(retryAfter) * 1_000);
  }
  return new Date(Date.now() + FALLBACK_RATE_LIMIT_WAIT_MS);
}

function toPathError(error: GraphqlFieldError): GithubGraphqlPathError {
  return {
    path: Array.isArray(error.path) ? error.path.join(".") : "",
    type: error.type ?? GithubGraphqlErrorType.Unknown,
    message: error.message,
  };
}

function readRateLimit(data: unknown): GithubRateLimitStatus | null {
  if (typeof data !== "object" || data === null) return null;
  const rateLimit = Reflect.get(data, "rateLimit");
  if (typeof rateLimit !== "object" || rateLimit === null) return null;

  const remaining = Reflect.get(rateLimit, "remaining");
  const resetAt = Reflect.get(rateLimit, "resetAt");
  if (typeof remaining !== "number" || typeof resetAt !== "string") return null;

  return {
    cost: Number(Reflect.get(rateLimit, "cost") ?? 0),
    remaining,
    resetAt,
    nodeCount: Number(Reflect.get(rateLimit, "nodeCount") ?? 0),
  };
}

function isSkippable(error: GraphqlFieldError): boolean {
  return (
    Array.isArray(error.path) &&
    error.path.length > 0 &&
    SKIPPABLE_ERROR_TYPES.has(error.type ?? "")
  );
}

// GitHub returns HTML for 502s, so a JSON parse failure arrives here as a plain
// SyntaxError rather than anything octokit recognises.
function toTransportError(error: unknown): Error {
  const status = error instanceof Error ? Reflect.get(error, "status") : null;
  if (typeof status !== "number") {
    return new GithubTransientError(
      error instanceof Error ? error.message : "GitHub request failed",
    );
  }

  const headers =
    error instanceof Error
      ? Reflect.get(Reflect.get(error, "response") ?? {}, "headers")
      : null;

  if (status === 401) return new GithubTokenInvalidError();
  if (status === 403 || status === 429) {
    return new GithubRateLimitError(resolveResetAt(headers));
  }
  if (status >= 500) {
    return new GithubTransientError(`GitHub returned ${status}`);
  }
  return new GithubGraphqlError(`GitHub returned ${status}`);
}

// /////////////////////////////////////////////
/* Client */
// /////////////////////////////////////////////

/**
 * Send an authenticated GraphQL query, separating per-field failures the caller
 * can skip from the ones that invalidate the whole response.
 */
export async function githubGraphqlRequest<TResponse>(
  input: GithubGraphqlRequestInput,
): Promise<GithubGraphqlResult<TResponse>> {
  try {
    const data = await graphql<TResponse>(input.query, {
      ...input.variables,
      headers: { authorization: `bearer ${input.accessToken}` },
    });
    return { data, skipped: [], rateLimit: readRateLimit(data) };
  } catch (error) {
    if (!(error instanceof GraphqlResponseError)) throw toTransportError(error);

    const fieldErrors: GraphqlFieldError[] = error.errors ?? [];

    const rateLimited = fieldErrors.find(
      (fieldError) => fieldError.type === GithubGraphqlErrorType.RateLimited,
    );
    if (rateLimited !== undefined) {
      throw new GithubRateLimitError(
        resolveResetAt(error.headers),
        rateLimited.message,
      );
    }

    const fatal = fieldErrors.filter((fieldError) => !isSkippable(fieldError));
    if (fatal.length > 0) {
      throw new GithubGraphqlError(
        fatal
          .map(
            (fieldError) =>
              `${fieldError.type ?? GithubGraphqlErrorType.Unknown}: ${fieldError.message}`,
          )
          .join("; "),
      );
    }

    return {
      data: error.data as TResponse,
      skipped: fieldErrors.map(toPathError),
      rateLimit: readRateLimit(error.data),
    };
  }
}
