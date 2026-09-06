import { describe, expect, test } from "vitest";
import {
  githubCheckRunDeliverySchema,
  githubCheckSuiteDeliverySchema,
  githubPullRequestDeliverySchema,
  githubPullRequestReviewDeliverySchema,
  githubPushDeliverySchema,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const REPOSITORY = { id: 42, full_name: "acme/assessment" };

const PULL_REQUEST = {
  number: 7,
  title: "Add the parser",
  body: null,
  state: "open",
  draft: false,
  created_at: "2026-09-01T10:00:00Z",
  updated_at: "2026-09-02T10:00:00Z",
  merged_at: null,
  closed_at: null,
  head: { sha: "abc123", ref: "feature/parser", label: "octocat:parser" },
  additions: 120,
  deletions: 30,
  changed_files: 4,
  commits: 6,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("githubPushDeliverySchema", () => {
  test("parses a branch push", () => {
    const parsed = githubPushDeliverySchema.parse({
      ref: "refs/heads/main",
      deleted: false,
      repository: REPOSITORY,
      pusher: { name: "octocat" },
    });

    expect(parsed.ref).toBe("refs/heads/main");
    expect(parsed.repository.id).toBe(42);
  });

  test("parses a push that omits the deleted flag", () => {
    expect(
      githubPushDeliverySchema.parse({
        ref: "refs/tags/v1",
        repository: REPOSITORY,
      }).deleted,
    ).toBeUndefined();
  });

  test("rejects a push naming no repository", () => {
    expect(() =>
      githubPushDeliverySchema.parse({ ref: "refs/heads/main" }),
    ).toThrow();
  });
});

describe("githubPullRequestDeliverySchema", () => {
  test("parses a full pull request payload", () => {
    const parsed = githubPullRequestDeliverySchema.parse({
      action: "opened",
      repository: REPOSITORY,
      pull_request: PULL_REQUEST,
      sender: { login: "octocat" },
    });

    expect(parsed.pull_request.number).toBe(7);
    expect(parsed.pull_request.additions).toBe(120);
  });

  test("parses a summary pull request that carries no size fields", () => {
    const {
      additions: _additions,
      deletions: _deletions,
      changed_files: _changedFiles,
      commits: _commits,
      ...summary
    } = PULL_REQUEST;

    const parsed = githubPullRequestDeliverySchema.parse({
      repository: REPOSITORY,
      pull_request: summary,
    });

    expect(parsed.pull_request.additions).toBeUndefined();
    expect(parsed.pull_request.number).toBe(7);
  });

  test("keeps unknown keys rather than rejecting a delivery nobody can replay", () => {
    const parsed = githubPullRequestDeliverySchema.parse({
      repository: REPOSITORY,
      pull_request: PULL_REQUEST,
      something_github_added_today: true,
    });

    expect(parsed["something_github_added_today"]).toBe(true);
  });

  test("rejects a payload with no pull request", () => {
    expect(() =>
      githubPullRequestDeliverySchema.parse({ repository: REPOSITORY }),
    ).toThrow();
  });
});

describe("githubPullRequestReviewDeliverySchema", () => {
  test("parses a submitted review", () => {
    const parsed = githubPullRequestReviewDeliverySchema.parse({
      action: "submitted",
      repository: REPOSITORY,
      pull_request: PULL_REQUEST,
      review: {
        id: 900,
        state: "approved",
        body: "Looks good",
        submitted_at: "2026-09-03T10:00:00Z",
        user: { login: "reviewer" },
      },
    });

    expect(parsed.review.id).toBe(900);
    expect(parsed.pull_request.number).toBe(7);
  });

  test("parses a review whose author GitHub cannot name", () => {
    const parsed = githubPullRequestReviewDeliverySchema.parse({
      repository: REPOSITORY,
      pull_request: { number: 7 },
      review: {
        id: 900,
        state: "commented",
        body: null,
        submitted_at: null,
        user: null,
      },
    });

    expect(parsed.review.user).toBeNull();
  });
});

describe("githubCheckRunDeliverySchema", () => {
  test("parses a completed check run", () => {
    const parsed = githubCheckRunDeliverySchema.parse({
      action: "completed",
      repository: REPOSITORY,
      check_run: {
        id: 5000,
        name: "test",
        head_sha: "abc123",
        status: "completed",
        conclusion: "success",
        started_at: "2026-09-03T10:00:00Z",
        completed_at: "2026-09-03T10:05:00Z",
        html_url: "https://github.com/acme/assessment/runs/5000",
        output: { title: "All good" },
      },
    });

    expect(parsed.check_run.conclusion).toBe("success");
  });

  test("parses a queued check run with no conclusion or times yet", () => {
    const parsed = githubCheckRunDeliverySchema.parse({
      repository: REPOSITORY,
      check_run: {
        id: 5001,
        name: "test",
        head_sha: "abc123",
        status: "queued",
        conclusion: null,
        started_at: null,
        completed_at: null,
        html_url: null,
      },
    });

    expect(parsed.check_run.conclusion).toBeNull();
  });
});

describe("githubCheckSuiteDeliverySchema", () => {
  test("parses a suite, which carries only the id its runs are fetched by", () => {
    const parsed = githubCheckSuiteDeliverySchema.parse({
      action: "completed",
      repository: REPOSITORY,
      check_suite: { id: 700, head_sha: "abc123", conclusion: "success" },
    });

    expect(parsed.check_suite.id).toBe(700);
  });
});
