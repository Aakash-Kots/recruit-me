import { describe, expect, test } from "vitest";
import { CAPTURE_PROJECTOR_VERSION } from "@/lib/constants/capture";
import { projectCommits } from "@/lib/helpers/capture-projector/project-commits";
import type { ProjectedRepositoryCommit } from "@/lib/types/capture";
import { atOffset, TEST_SCOPE_ID } from "./_capture-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const OTHER_SCOPE_ID = "7d1e2f3a-4b5c-4d6e-8f9a-0b1c2d3e4f5a";

const CANDIDATE_COMMIT: ProjectedRepositoryCommit = {
  sha: "1".repeat(40),
  message: "feat: raise the queue limit",
  authoredAt: atOffset(0),
  committedAt: atOffset(60_000),
  additions: 4,
  deletions: 1,
  changedFileCount: null,
  afterDeadline: false,
  isCandidateAuthored: true,
  isBaseline: false,
  isMergeCommit: false,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("projectCommits", () => {
  test("a counted candidate commit becomes one row", async () => {
    const [row] = await projectCommits({
      scopeId: TEST_SCOPE_ID,
      commits: [CANDIDATE_COMMIT],
    });
    expect(row).toEqual({
      id: expect.any(String),
      scopeId: TEST_SCOPE_ID,
      projectorVersion: CAPTURE_PROJECTOR_VERSION,
      sha: CANDIDATE_COMMIT.sha,
      message: "feat: raise the queue limit",
      authoredAt: atOffset(0),
      committedAt: atOffset(60_000),
      linesAdded: 4,
      linesRemoved: 1,
      filesChanged: null,
      afterDeadline: false,
    });
  });

  test("baseline, merge and other authors' commits are dropped", async () => {
    const rows = await projectCommits({
      scopeId: TEST_SCOPE_ID,
      commits: [
        { ...CANDIDATE_COMMIT, sha: "2".repeat(40), isBaseline: true },
        { ...CANDIDATE_COMMIT, sha: "3".repeat(40), isMergeCommit: true },
        {
          ...CANDIDATE_COMMIT,
          sha: "4".repeat(40),
          isCandidateAuthored: false,
        },
      ],
    });
    expect(rows).toEqual([]);
  });

  test("the same sha in two scopes gets two ids, the same in each run", async () => {
    const [first] = await projectCommits({
      scopeId: TEST_SCOPE_ID,
      commits: [CANDIDATE_COMMIT],
    });
    const [again] = await projectCommits({
      scopeId: TEST_SCOPE_ID,
      commits: [CANDIDATE_COMMIT],
    });
    const [retake] = await projectCommits({
      scopeId: OTHER_SCOPE_ID,
      commits: [CANDIDATE_COMMIT],
    });
    expect(again?.id).toBe(first?.id);
    expect(retake?.id).not.toBe(first?.id);
  });
});
