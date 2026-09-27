import { describe, expect, test } from "vitest";
import { toAssessmentCommit } from "@/lib/helpers/assessments/to-assessment-commit";
import type { AssessmentCommitNode } from "@/lib/types/github";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NODE: AssessmentCommitNode = {
  oid: "abc123",
  message: "Add the parser",
  authoredDate: "2026-09-01T10:00:00Z",
  committedDate: "2026-09-01T10:05:00Z",
  additions: 40,
  deletions: 5,
  changedFilesIfAvailable: 3,
  parents: { totalCount: 1 },
  author: { user: { login: "octocat" } },
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toAssessmentCommit", () => {
  test("maps every field a stored commit carries", () => {
    expect(
      toAssessmentCommit({
        node: NODE,
        candidateGithubLogin: "octocat",
        isAfterDeadline: false,
      }),
    ).toEqual({
      sha: "abc123",
      message: "Add the parser",
      authoredAt: new Date("2026-09-01T10:00:00Z"),
      committedAt: new Date("2026-09-01T10:05:00Z"),
      additions: 40,
      deletions: 5,
      changedFileCount: 3,
      isCandidateAuthored: true,
      isBaseline: false,
      isMergeCommit: false,
      isAfterDeadline: false,
    });
  });

  test("carries the push's lateness onto the commit", () => {
    expect(
      toAssessmentCommit({
        node: NODE,
        candidateGithubLogin: "octocat",
        isAfterDeadline: true,
      }).isAfterDeadline,
    ).toBe(true);
  });

  test.each([
    ["OctoCat", "octocat"],
    ["octocat", "OCTOCAT"],
  ])(
    "matches the login %s against %s case-insensitively",
    (login, candidate) => {
      const commit = toAssessmentCommit({
        node: { ...NODE, author: { user: { login } } },
        candidateGithubLogin: candidate,
        isAfterDeadline: false,
      });

      expect(commit.isCandidateAuthored).toBe(true);
    },
  );

  test("reads a commit from another login as not the candidate's", () => {
    const commit = toAssessmentCommit({
      node: { ...NODE, author: { user: { login: "reviewer" } } },
      candidateGithubLogin: "octocat",
      isAfterDeadline: false,
    });

    expect(commit.isCandidateAuthored).toBe(false);
  });

  test("reads an unlinked author as not the candidate's", () => {
    const commit = toAssessmentCommit({
      node: { ...NODE, author: { user: null } },
      candidateGithubLogin: "octocat",
      isAfterDeadline: false,
    });

    expect(commit.isCandidateAuthored).toBe(false);
  });

  test("marks a commit with more than one parent as a merge", () => {
    const commit = toAssessmentCommit({
      node: { ...NODE, parents: { totalCount: 2 } },
      candidateGithubLogin: "octocat",
      isAfterDeadline: false,
    });

    expect(commit.isMergeCommit).toBe(true);
  });

  test("keeps a null changed file count rather than reporting zero files", () => {
    const commit = toAssessmentCommit({
      node: { ...NODE, changedFilesIfAvailable: null },
      candidateGithubLogin: "octocat",
      isAfterDeadline: false,
    });

    expect(commit.changedFileCount).toBeNull();
  });

  test("never marks a lone node as baseline", () => {
    expect(
      toAssessmentCommit({
        node: NODE,
        candidateGithubLogin: "octocat",
        isAfterDeadline: false,
      }).isBaseline,
    ).toBe(false);
  });
});
