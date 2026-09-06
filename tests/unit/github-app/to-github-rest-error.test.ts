import { describe, expect, test } from "vitest";
import {
  GithubRateLimitError,
  GithubResourceNotFoundError,
  GithubRestError,
  GithubTokenInvalidError,
  GithubTransientError,
} from "@/lib/errors/github";
import { toGithubRestError } from "@/server/github/to-github-rest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FakeRestFailureInput = {
  status: number;
  headers?: Record<string, string>;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Shaped like Octokit's RequestError rather than constructed from it: that class
// is a transitive, and the mapper duck-types on `status` for the same reason.
function fakeRestFailure({ status, headers = {} }: FakeRestFailureInput): Error {
  const error = new Error(`GitHub returned ${status}`);
  return Object.assign(error, { status, response: { headers } });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toGithubRestError", () => {
  test("401 is a dead token", () => {
    expect(toGithubRestError(fakeRestFailure({ status: 401 }))).toBeInstanceOf(
      GithubTokenInvalidError,
    );
  });

  test("404 is a missing resource, not a transport failure", () => {
    expect(toGithubRestError(fakeRestFailure({ status: 404 }))).toBeInstanceOf(
      GithubResourceNotFoundError,
    );
  });

  test("403 with an exhausted budget is a rate limit carrying its reset", () => {
    const mapped = toGithubRestError(
      fakeRestFailure({
        status: 403,
        headers: {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": "1800000000",
        },
      }),
    );

    expect(mapped).toBeInstanceOf(GithubRateLimitError);
    expect((mapped as GithubRateLimitError).resetAt.getTime()).toBe(
      1_800_000_000_000,
    );
  });

  test("429 with a retry-after is a rate limit too", () => {
    expect(
      toGithubRestError(
        fakeRestFailure({ status: 429, headers: { "retry-after": "60" } }),
      ),
    ).toBeInstanceOf(GithubRateLimitError);
  });

  // A permission the installation was never granted: no retry changes it.
  test("a plain 403 is a permanent REST failure, not a rate limit", () => {
    const mapped = toGithubRestError(fakeRestFailure({ status: 403 }));

    expect(mapped).toBeInstanceOf(GithubRestError);
    expect(mapped).not.toBeInstanceOf(GithubRateLimitError);
  });

  test("5xx is retriable", () => {
    expect(toGithubRestError(fakeRestFailure({ status: 502 }))).toBeInstanceOf(
      GithubTransientError,
    );
  });

  test("something thrown with no status at all is retriable", () => {
    expect(toGithubRestError(new Error("socket hang up"))).toBeInstanceOf(
      GithubTransientError,
    );
    expect(toGithubRestError("not an error")).toBeInstanceOf(
      GithubTransientError,
    );
  });
});
