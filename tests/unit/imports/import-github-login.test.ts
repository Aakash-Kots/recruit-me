import { beforeEach, describe, expect, test, vi } from "vitest";
import { GithubImportItemStatus } from "@/lib/enums/imports";
import type { DbOrTransaction } from "@/server/db/client";
import { importGithubLogin } from "@/server/services/imports/import-github-login";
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

// The service takes its database as an argument, so the insert can be stubbed
// without the suite standing up a connection.
function buildDatabase(returnedRows: { id: string }[]): DbOrTransaction {
  return {
    insert: () => ({
      values: () => ({ returning: () => Promise.resolve(returnedRows) }),
    }),
  } as unknown as DbOrTransaction;
}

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

describe("importGithubLogin", () => {
  beforeEach(() => {
    vi.mocked(readPublicGithubIdentity).mockReset();
    vi.mocked(findGithubAccountByGithubUserDatabaseId).mockReset();
  });

  test("fails unretryably when GitHub knows no such login", async () => {
    vi.mocked(readPublicGithubIdentity).mockResolvedValue(null);

    const outcome = await importGithubLogin({
      login: "ghost",
      isSearchable: false,
      database: buildDatabase([]),
    });

    expect(outcome).toEqual({
      status: GithubImportItemStatus.Failed,
      error: "no such GitHub account",
      isRetryable: false,
    });
  });

  // Keyed on the numeric id, so a renamed login still reads as the same person.
  test("skips a login already on the platform", async () => {
    vi.mocked(readPublicGithubIdentity).mockResolvedValue(buildIdentity());
    vi.mocked(findGithubAccountByGithubUserDatabaseId).mockResolvedValue({
      githubAccountId: "ga_1",
      candidateProfileId: "cp_1",
      ownerUserId: null,
    });

    const outcome = await importGithubLogin({
      login: "octocat",
      isSearchable: false,
      database: buildDatabase([]),
    });

    expect(outcome).toEqual({
      status: GithubImportItemStatus.Skipped,
      candidateProfileId: "cp_1",
    });
  });

  test("imports a login nobody has claimed", async () => {
    vi.mocked(readPublicGithubIdentity).mockResolvedValue(buildIdentity());
    vi.mocked(findGithubAccountByGithubUserDatabaseId).mockResolvedValue(null);

    const outcome = await importGithubLogin({
      login: "octocat",
      isSearchable: true,
      database: buildDatabase([{ id: "cp_new" }]),
    });

    expect(outcome).toEqual({
      status: GithubImportItemStatus.Imported,
      candidateProfileId: "cp_new",
    });
  });

  // Retryable, unlike a missing login: an insert returning nothing is a fault
  // that a second attempt could get past.
  test("fails retryably when the profile insert returns no row", async () => {
    vi.mocked(readPublicGithubIdentity).mockResolvedValue(buildIdentity());
    vi.mocked(findGithubAccountByGithubUserDatabaseId).mockResolvedValue(null);

    const outcome = await importGithubLogin({
      login: "octocat",
      isSearchable: false,
      database: buildDatabase([]),
    });

    expect(outcome).toEqual({
      status: GithubImportItemStatus.Failed,
      error: "the profile insert returned no row",
      isRetryable: true,
    });
  });
});
