import { describe, expect, test } from "vitest";
import { GithubCommitAttributionError } from "@/lib/errors/github";
import { toIngestedCommit } from "@/lib/helpers/github/to-ingested-commit";
import type { GithubCommitNode } from "@/lib/types/github";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CANDIDATE_ID = "48946045";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildNode(overrides: Partial<GithubCommitNode> = {}): GithubCommitNode {
  return {
    oid: "b8dc130e90514aab3652d30fedf42f5a709c5a09",
    message: "feat(db): add search pipeline foundations",
    authoredDate: "2026-08-30T12:00:00Z",
    committedDate: "2026-08-31T09:30:00Z",
    additions: 665,
    deletions: 114,
    changedFilesIfAvailable: 27,
    author: { user: { databaseId: 48946045 } },
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toIngestedCommit attribution", () => {
  test("a commit authored by the candidate is accepted", () => {
    expect(toIngestedCommit(buildNode(), CANDIDATE_ID)?.sha).toBe(
      "b8dc130e90514aab3652d30fedf42f5a709c5a09",
    );
  });

  test("a commit attributed to another account is refused", () => {
    const node = buildNode({ author: { user: { databaseId: 19864447 } } });

    expect(() => toIngestedCommit(node, CANDIDATE_ID)).toThrow(
      GithubCommitAttributionError,
    );
  });

  // A deleted or never-linked author node says nothing about who wrote the
  // commit, and one such row used to abort the candidate's whole ingest.
  test("an unresolvable author is dropped rather than stored", () => {
    expect(toIngestedCommit(buildNode({ author: null }), CANDIDATE_ID)).toBeNull();
    expect(
      toIngestedCommit(buildNode({ author: { user: null } }), CANDIDATE_ID),
    ).toBeNull();
    expect(
      toIngestedCommit(
        buildNode({ author: { user: { databaseId: null } } }),
        CANDIDATE_ID,
      ),
    ).toBeNull();
  });

  test("a null author id does not coerce into a match", () => {
    // String(null) is "null", so a loose comparison against the string "null"
    // would silently accept an unattributed commit as this candidate's work.
    expect(
      toIngestedCommit(
        buildNode({ author: { user: { databaseId: null } } }),
        "null",
      ),
    ).toBeNull();
  });
});

describe("toIngestedCommit mapping", () => {
  test("dates are parsed and author and commit times stay distinct", () => {
    const commit = toIngestedCommit(buildNode(), CANDIDATE_ID);

    expect(commit?.authoredAt).toEqual(new Date("2026-08-30T12:00:00Z"));
    expect(commit?.committedAt).toEqual(new Date("2026-08-31T09:30:00Z"));
  });

  test("an unknown changed-file count is preserved as null, not zero", () => {
    const commit = toIngestedCommit(
      buildNode({ changedFilesIfAvailable: null }),
      CANDIDATE_ID,
    );

    expect(commit?.changedFileCount).toBeNull();
  });

  test("a genuine zero changed-file count is preserved", () => {
    const commit = toIngestedCommit(
      buildNode({ changedFilesIfAvailable: 0 }),
      CANDIDATE_ID,
    );

    expect(commit?.changedFileCount).toBe(0);
  });

  test("stats carry through unchanged", () => {
    const commit = toIngestedCommit(buildNode(), CANDIDATE_ID);

    expect(commit?.additions).toBe(665);
    expect(commit?.deletions).toBe(114);
  });
});
