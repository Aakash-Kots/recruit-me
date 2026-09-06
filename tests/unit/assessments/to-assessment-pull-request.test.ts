import { describe, expect, test } from "vitest";
import { PullRequestState } from "@/lib/enums/assessments";
import { toAssessmentPullRequest } from "@/lib/helpers/assessments/to-assessment-pull-request";
import type { GithubPullRequestObject } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PULL_REQUEST: GithubPullRequestObject = {
  number: 7,
  title: "Add the parser",
  body: "Closes the brief",
  state: "open",
  draft: false,
  created_at: "2026-09-01T10:00:00Z",
  updated_at: "2026-09-02T10:00:00Z",
  merged_at: null,
  closed_at: null,
  head: { sha: "abc123", ref: "feature/parser" },
  additions: 120,
  deletions: 30,
  changed_files: 4,
  commits: 6,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toAssessmentPullRequest", () => {
  test("maps every field a stored pull request carries", () => {
    expect(toAssessmentPullRequest(PULL_REQUEST)).toEqual({
      number: 7,
      title: "Add the parser",
      body: "Closes the brief",
      state: PullRequestState.Open,
      isDraft: false,
      headSha: "abc123",
      headRef: "feature/parser",
      stats: {
        additions: 120,
        deletions: 30,
        changedFileCount: 4,
        commitCount: 6,
      },
      openedAt: new Date("2026-09-01T10:00:00Z"),
      mergedAt: null,
      closedAt: null,
      githubUpdatedAt: new Date("2026-09-02T10:00:00Z"),
    });
  });

  test("reads a merged pull request as merged, not as closed", () => {
    const mapped = toAssessmentPullRequest({
      ...PULL_REQUEST,
      state: "closed",
      merged_at: "2026-09-03T10:00:00Z",
      closed_at: "2026-09-03T10:00:00Z",
    });

    expect(mapped.state).toBe(PullRequestState.Merged);
    expect(mapped.mergedAt).toEqual(new Date("2026-09-03T10:00:00Z"));
  });

  test("reads a closed unmerged pull request as closed", () => {
    const mapped = toAssessmentPullRequest({
      ...PULL_REQUEST,
      state: "closed",
      closed_at: "2026-09-03T10:00:00Z",
    });

    expect(mapped.state).toBe(PullRequestState.Closed);
  });

  test("reads a draft pull request as a draft", () => {
    expect(toAssessmentPullRequest({ ...PULL_REQUEST, draft: true }).isDraft).toBe(
      true,
    );
  });

  test("treats an absent draft flag as not a draft", () => {
    const { draft: _draft, ...withoutDraft } = PULL_REQUEST;
    expect(toAssessmentPullRequest(withoutDraft).isDraft).toBe(false);
  });

  test.each([
    ["additions"],
    ["deletions"],
    ["changed_files"],
    ["commits"],
  ] as const)("reports no stats when %s is missing", (field) => {
    const { [field]: _omitted, ...summary } = PULL_REQUEST;
    expect(toAssessmentPullRequest(summary).stats).toBeNull();
  });

  test("keeps a null body rather than an empty description", () => {
    expect(toAssessmentPullRequest({ ...PULL_REQUEST, body: null }).body).toBeNull();
  });
});
