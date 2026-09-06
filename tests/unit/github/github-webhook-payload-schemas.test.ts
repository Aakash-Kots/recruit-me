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

const REPOSITORY = { id: 5150, full_name: "acme/take-home-alex" };

const PULL_REQUEST = {
  number: 4,
  title: "Add the rate limiter",
  body: null,
  state: "open",
  draft: false,
  created_at: "2026-09-01T10:00:00Z",
  updated_at: "2026-09-02T11:00:00Z",
  merged_at: null,
  closed_at: null,
  head: { sha: "a".repeat(40), ref: "rate-limiter" },
  additions: 210,
  deletions: 14,
  changed_files: 6,
  commits: 3,
};

const CHECK_RUN = {
  id: 99001,
  name: "test",
  head_sha: "a".repeat(40),
  status: "completed",
  conclusion: "success",
  started_at: "2026-09-02T10:58:00Z",
  completed_at: "2026-09-02T11:00:00Z",
  html_url: "https://github.com/acme/take-home-alex/runs/99001",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("githubPushDeliverySchema", () => {
  test("parses a branch push", () => {
    const parsed = githubPushDeliverySchema.parse({
      ref: "refs/heads/rate-limiter",
      repository: REPOSITORY,
    });

    expect(parsed.ref).toBe("refs/heads/rate-limiter");
    expect(parsed.repository.id).toBe(5150);
  });

  test("keeps deleted, which marks a branch removal rather than a walk", () => {
    const parsed = githubPushDeliverySchema.parse({
      ref: "refs/heads/rate-limiter",
      deleted: true,
      repository: REPOSITORY,
    });

    expect(parsed.deleted).toBe(true);
  });

  test("tolerates the fields GitHub sends that nothing here reads", () => {
    expect(() =>
      githubPushDeliverySchema.parse({
        ref: "refs/heads/main",
        repository: REPOSITORY,
        pusher: { name: "alex" },
        commits: [{ id: "b".repeat(40) }],
        forced: false,
      }),
    ).not.toThrow();
  });
});

describe("githubPullRequestDeliverySchema", () => {
  test("parses a pull request with its stats", () => {
    const parsed = githubPullRequestDeliverySchema.parse({
      action: "synchronize",
      repository: REPOSITORY,
      pull_request: PULL_REQUEST,
    });

    expect(parsed.pull_request.additions).toBe(210);
    expect(parsed.pull_request.head.ref).toBe("rate-limiter");
  });

  // The REST list omits all four, so a schema that required them would reject
  // exactly the payload the reconcile runs on.
  test("parses a pull request with no stats at all", () => {
    const parsed = githubPullRequestDeliverySchema.parse({
      repository: REPOSITORY,
      pull_request: {
        ...PULL_REQUEST,
        additions: undefined,
        deletions: undefined,
        changed_files: undefined,
        commits: undefined,
      },
    });

    expect(parsed.pull_request.additions).toBeUndefined();
    expect(parsed.pull_request.changed_files).toBeUndefined();
  });

  test("parses a merged pull request", () => {
    const parsed = githubPullRequestDeliverySchema.parse({
      repository: REPOSITORY,
      pull_request: {
        ...PULL_REQUEST,
        state: "closed",
        merged_at: "2026-09-03T09:00:00Z",
        closed_at: "2026-09-03T09:00:00Z",
      },
    });

    expect(parsed.pull_request.merged_at).toBe("2026-09-03T09:00:00Z");
  });

  test("rejects a payload with no pull request", () => {
    expect(() =>
      githubPullRequestDeliverySchema.parse({ repository: REPOSITORY }),
    ).toThrow();
  });
});

describe("githubPullRequestReviewDeliverySchema", () => {
  test("parses a submitted review and the pull request it belongs to", () => {
    const parsed = githubPullRequestReviewDeliverySchema.parse({
      action: "submitted",
      repository: REPOSITORY,
      pull_request: PULL_REQUEST,
      review: {
        id: 771,
        state: "approved",
        body: "Reads well",
        submitted_at: "2026-09-02T12:00:00Z",
        user: { login: "reviewer-sam" },
      },
    });

    expect(parsed.review.state).toBe("approved");
    expect(parsed.pull_request.number).toBe(4);
  });

  // A deleted GitHub account leaves the review with no user, which the mapper
  // drops rather than attributing to nobody.
  test("parses a review whose author is gone", () => {
    const parsed = githubPullRequestReviewDeliverySchema.parse({
      repository: REPOSITORY,
      pull_request: { number: 4 },
      review: {
        id: 772,
        state: "commented",
        submitted_at: "2026-09-02T12:05:00Z",
        user: null,
      },
    });

    expect(parsed.review.user).toBeNull();
  });
});

describe("githubCheckRunDeliverySchema", () => {
  test("parses a completed run", () => {
    const parsed = githubCheckRunDeliverySchema.parse({
      action: "completed",
      repository: REPOSITORY,
      check_run: CHECK_RUN,
    });

    expect(parsed.check_run.id).toBe(99001);
    expect(parsed.check_run.conclusion).toBe("success");
  });

  test("parses a queued run, which has no conclusion or completion", () => {
    const parsed = githubCheckRunDeliverySchema.parse({
      action: "created",
      repository: REPOSITORY,
      check_run: {
        ...CHECK_RUN,
        status: "queued",
        conclusion: null,
        started_at: null,
        completed_at: null,
      },
    });

    expect(parsed.check_run.conclusion).toBeNull();
    expect(parsed.check_run.completed_at).toBeNull();
  });
});

describe("githubCheckSuiteDeliverySchema", () => {
  // The suite is only ever an id to fetch runs by, so the schema reads nothing
  // else from a payload that carries no runs.
  test("parses a completed suite", () => {
    const parsed = githubCheckSuiteDeliverySchema.parse({
      action: "completed",
      repository: REPOSITORY,
      check_suite: {
        id: 40404,
        head_sha: "a".repeat(40),
        conclusion: "failure",
      },
    });

    expect(parsed.check_suite.id).toBe(40404);
  });

  test("rejects a payload with no suite", () => {
    expect(() =>
      githubCheckSuiteDeliverySchema.parse({ repository: REPOSITORY }),
    ).toThrow();
  });
});
