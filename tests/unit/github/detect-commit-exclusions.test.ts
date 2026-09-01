import { describe, expect, test } from "vitest";
import {
  GITHUB_BULK_IMPORT_ADDITION_LIMIT,
  GITHUB_BULK_IMPORT_FILE_LIMIT,
  GITHUB_DAILY_COMMIT_LIMIT,
} from "@/lib/constants/github";
import { GithubCommitExclusionReason } from "@/lib/enums/github";
import { detectCommitExclusions } from "@/lib/helpers/github/detect-commit-exclusions";
import type { CommitExclusionCandidate } from "@/lib/types/github";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildCommit(
  overrides: Partial<CommitExclusionCandidate> = {},
): CommitExclusionCandidate {
  return {
    githubRepositoryId: "repository-1",
    sha: "a1b2c3",
    authoredAt: new Date("2026-03-04T10:00:00Z"),
    additions: 120,
    changedFileCount: 4,
    ...overrides,
  };
}

function buildDayOfCommits(
  count: number,
  overrides: Partial<CommitExclusionCandidate> = {},
): CommitExclusionCandidate[] {
  return Array.from({ length: count }, (_, index) =>
    buildCommit({ sha: `sha-${index}`, ...overrides }),
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("detectCommitExclusions leaves ordinary work alone", () => {
  test("a routine commit is not excluded", () => {
    expect(detectCommitExclusions([buildCommit()])).toEqual([]);
  });

  test("a large but plausible feature commit is not excluded", () => {
    const commits = [buildCommit({ additions: 4_000, changedFileCount: 60 })];

    expect(detectCommitExclusions(commits)).toEqual([]);
  });

  test("no commits produces no exclusions", () => {
    expect(detectCommitExclusions([])).toEqual([]);
  });

  test("a busy but human day is not excluded", () => {
    const commits = buildDayOfCommits(GITHUB_DAILY_COMMIT_LIMIT);

    expect(detectCommitExclusions(commits)).toEqual([]);
  });
});

describe("detectCommitExclusions flags bulk imports", () => {
  test("additions past the limit are excluded", () => {
    const commits = [
      buildCommit({ additions: GITHUB_BULK_IMPORT_ADDITION_LIMIT + 1 }),
    ];

    expect(detectCommitExclusions(commits)).toEqual([
      {
        githubRepositoryId: "repository-1",
        sha: "a1b2c3",
        reason: GithubCommitExclusionReason.BulkImport,
      },
    ]);
  });

  test("additions exactly at the limit are kept", () => {
    const commits = [
      buildCommit({ additions: GITHUB_BULK_IMPORT_ADDITION_LIMIT }),
    ];

    expect(detectCommitExclusions(commits)).toEqual([]);
  });

  test("changed files past the limit are excluded", () => {
    const commits = [
      buildCommit({ changedFileCount: GITHUB_BULK_IMPORT_FILE_LIMIT + 1 }),
    ];

    expect(detectCommitExclusions(commits).at(0)?.reason).toBe(
      GithubCommitExclusionReason.BulkImport,
    );
  });

  test("an unknown changed-file count is not treated as zero or as huge", () => {
    const commits = [buildCommit({ changedFileCount: null })];

    expect(detectCommitExclusions(commits)).toEqual([]);
  });
});

describe("detectCommitExclusions flags implausible cadence", () => {
  test("a day past the limit excludes every commit that day", () => {
    const commits = buildDayOfCommits(GITHUB_DAILY_COMMIT_LIMIT + 1);
    const exclusions = detectCommitExclusions(commits);

    expect(exclusions).toHaveLength(GITHUB_DAILY_COMMIT_LIMIT + 1);
    expect(
      exclusions.every(
        (exclusion) =>
          exclusion.reason === GithubCommitExclusionReason.ImplausibleCadence,
      ),
    ).toBe(true);
  });

  test("cadence counts account-wide, not per repository", () => {
    // Split across two repositories, so a per-repository count would stay under.
    const half = Math.ceil((GITHUB_DAILY_COMMIT_LIMIT + 1) / 2);
    const commits = [
      ...buildDayOfCommits(half, { githubRepositoryId: "repository-1" }),
      ...buildDayOfCommits(half, { githubRepositoryId: "repository-2" }),
    ].map((commit, index) => ({ ...commit, sha: `sha-${index}` }));

    expect(detectCommitExclusions(commits)).toHaveLength(commits.length);
  });

  test("an adjacent quiet day is untouched", () => {
    const busy = buildDayOfCommits(GITHUB_DAILY_COMMIT_LIMIT + 1);
    const quiet = buildCommit({
      sha: "quiet-day",
      authoredAt: new Date("2026-03-05T10:00:00Z"),
    });
    const exclusions = detectCommitExclusions([...busy, quiet]);

    expect(exclusions.some((exclusion) => exclusion.sha === "quiet-day")).toBe(
      false,
    );
  });

  test("days are bucketed in UTC, not local time", () => {
    const commits = [
      buildCommit({ sha: "a", authoredAt: new Date("2026-03-04T23:59:00Z") }),
      buildCommit({ sha: "b", authoredAt: new Date("2026-03-05T00:01:00Z") }),
    ];

    expect(detectCommitExclusions(commits)).toEqual([]);
  });
});

describe("detectCommitExclusions precedence", () => {
  test("a bulk import on an overloaded day reports the import", () => {
    const commits = [
      ...buildDayOfCommits(GITHUB_DAILY_COMMIT_LIMIT),
      buildCommit({
        sha: "import",
        additions: GITHUB_BULK_IMPORT_ADDITION_LIMIT + 1,
      }),
    ];
    const importExclusion = detectCommitExclusions(commits).find(
      (exclusion) => exclusion.sha === "import",
    );

    expect(importExclusion?.reason).toBe(
      GithubCommitExclusionReason.BulkImport,
    );
  });
});
