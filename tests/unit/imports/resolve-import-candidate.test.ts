import { beforeEach, describe, expect, test, vi } from "vitest";
import { GithubImportItemStatus } from "@/lib/enums/imports";
import { resolveImportCandidate } from "@/server/services/imports/resolve-import-candidate";
import { findGithubAccountByGithubUserDatabaseId } from "@/server/services/github/find-github-account-by-github-user-database-id";
import { readPublicGithubIdentity } from "@/server/services/github/read-public-github-identity";

// Both are read at module load — @/env validates on import and @/server/db/client
// builds a pool — so neither can reach a test that only exercises branch logic.
vi.mock("@/env", () => ({ env: { GITHUB_IMPORT_TOKEN: "test-token" } }));
vi.mock("@/server/db/client", () => ({ db: {} }));
vi.mock("@/server/services/github/read-public-github-identity", () => ({
  readPublicGithubIdentity: vi.fn(),
}));
vi.mock(
  "@/server/services/github/find-github-account-by-github-user-database-id",
  () => ({ findGithubAccountByGithubUserDatabaseId: vi.fn() }),
);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildIdentity() {
  return {
    id: "MDQ6VXNlcjE=",
    databaseId: 583231,
    login: "octocat",
    name: "The Octocat",
    avatarUrl: "https://avatars.githubusercontent.com/u/583231?v=4",
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveImportCandidate", () => {
  beforeEach(() => {
    vi.mocked(readPublicGithubIdentity).mockReset();
    vi.mocked(findGithubAccountByGithubUserDatabaseId).mockReset();
  });

  test("reports an unknown login as an unretryable failure", async () => {
    vi.mocked(readPublicGithubIdentity).mockResolvedValue(null);

    const resolved = await resolveImportCandidate({ login: "ghost" });

    expect(resolved).toEqual({
      isImportable: false,
      outcome: {
        status: GithubImportItemStatus.Failed,
        error: "no such GitHub account",
        isRetryable: false,
      },
    });
  });

  // Keyed on the numeric id, so a renamed login still reads as the same person.
  test("reports a login already on the platform as skipped", async () => {
    vi.mocked(readPublicGithubIdentity).mockResolvedValue(buildIdentity());
    vi.mocked(findGithubAccountByGithubUserDatabaseId).mockResolvedValue({
      githubAccountId: "ga_1",
      candidateProfileId: "cp_1",
      ownerUserId: null,
    });

    const resolved = await resolveImportCandidate({ login: "octocat" });

    expect(resolved).toEqual({
      isImportable: false,
      outcome: {
        status: GithubImportItemStatus.Skipped,
        candidateProfileId: "cp_1",
      },
    });
    expect(
      vi.mocked(findGithubAccountByGithubUserDatabaseId).mock.calls[0]?.[0],
    ).toMatchObject({ githubUserDatabaseId: "583231" });
  });

  test("returns display identity for a login nobody has claimed", async () => {
    vi.mocked(readPublicGithubIdentity).mockResolvedValue(buildIdentity());
    vi.mocked(findGithubAccountByGithubUserDatabaseId).mockResolvedValue(null);

    const resolved = await resolveImportCandidate({ login: "octocat" });

    // The GitHub identity travels with the resolution so the caller can write
    // the account row in the same transaction as the profile.
    expect(resolved).toEqual({
      isImportable: true,
      login: "octocat",
      githubUserNodeId: "MDQ6VXNlcjE=",
      githubUserDatabaseId: "583231",
      displayName: "The Octocat",
      avatarUrl: "https://avatars.githubusercontent.com/u/583231?v=4",
    });
  });
});
