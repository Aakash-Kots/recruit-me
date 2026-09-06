import { describe, expect, test } from "vitest";
import { toCandidateDisplayIdentity } from "@/lib/helpers/github/to-candidate-display-identity";
import type { GithubPublicIdentityNode } from "@/lib/types/github";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildNode(
  overrides: Partial<GithubPublicIdentityNode> = {},
): GithubPublicIdentityNode {
  return {
    id: "MDQ6VXNlcjE=",
    databaseId: 1,
    login: "octocat",
    name: "The Octocat",
    avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCandidateDisplayIdentity", () => {
  test("falls back to the login when GitHub returns no name", () => {
    expect(toCandidateDisplayIdentity(buildNode({ name: null }))).toEqual({
      displayName: "octocat",
      avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
    });
  });

  test("falls back to the login when the name is only whitespace", () => {
    const identity = toCandidateDisplayIdentity(buildNode({ name: "   " }));

    expect(identity.displayName).toBe("octocat");
  });

  test("prefers the name when GitHub has one, trimmed", () => {
    const identity = toCandidateDisplayIdentity(
      buildNode({ name: "  The Octocat  " }),
    );

    expect(identity.displayName).toBe("The Octocat");
  });

  test("reports an empty avatar url as absent rather than empty", () => {
    const identity = toCandidateDisplayIdentity(buildNode({ avatarUrl: "" }));

    expect(identity.avatarUrl).toBeNull();
  });
});
