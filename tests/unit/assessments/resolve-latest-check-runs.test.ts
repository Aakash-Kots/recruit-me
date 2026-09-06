import { describe, expect, test } from "vitest";
import {
  CheckRunConclusion,
  CheckRunStatus,
  PullRequestCiVerdict,
} from "@/lib/enums/assessments";
import {
  resolveLatestCheckRuns,
  resolvePullRequestCiVerdict,
} from "@/lib/helpers/assessments/resolve-latest-check-runs";
import type {
  AssessmentCheckRunCandidate,
  AssessmentCheckRunView,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const HEAD_SHA = "abc123";

function completedRun(
  githubCheckRunId: string,
  name: string,
  conclusion: CheckRunConclusion,
  headSha = HEAD_SHA,
): AssessmentCheckRunCandidate {
  return {
    githubCheckRunId,
    headSha,
    name,
    status: CheckRunStatus.Completed,
    conclusion,
    htmlUrl: `https://github.com/checks/${githubCheckRunId}`,
  };
}

function view(
  status: CheckRunStatus,
  conclusion: CheckRunConclusion | null,
): AssessmentCheckRunView {
  return { name: "test", status, conclusion, htmlUrl: null };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveLatestCheckRuns", () => {
  test("drops runs from another head sha", () => {
    const runs = resolveLatestCheckRuns({
      runs: [
        completedRun("1", "lint", CheckRunConclusion.Failure, "older-sha"),
        completedRun("2", "test", CheckRunConclusion.Success),
      ],
      headSha: HEAD_SHA,
    });

    expect(runs.map((run) => run.name)).toEqual(["test"]);
  });

  test("keeps one run per name, the one with the greatest id", () => {
    const runs = resolveLatestCheckRuns({
      runs: [
        completedRun("10", "test", CheckRunConclusion.Failure),
        completedRun("11", "test", CheckRunConclusion.Success),
      ],
      headSha: HEAD_SHA,
    });

    expect(runs).toEqual([
      {
        name: "test",
        status: CheckRunStatus.Completed,
        conclusion: CheckRunConclusion.Success,
        htmlUrl: "https://github.com/checks/11",
      },
    ]);
  });

  test("lets a queued re-run beat the completed run it replaces", () => {
    const runs = resolveLatestCheckRuns({
      runs: [
        completedRun("10", "test", CheckRunConclusion.Failure),
        {
          githubCheckRunId: "11",
          headSha: HEAD_SHA,
          name: "test",
          status: CheckRunStatus.Queued,
          conclusion: null,
          htmlUrl: null,
        },
      ],
      headSha: HEAD_SHA,
    });

    expect(runs[0]?.status).toBe(CheckRunStatus.Queued);
  });

  test("orders the runs by name", () => {
    const runs = resolveLatestCheckRuns({
      runs: [
        completedRun("1", "typecheck", CheckRunConclusion.Success),
        completedRun("2", "build", CheckRunConclusion.Success),
        completedRun("3", "lint", CheckRunConclusion.Success),
      ],
      headSha: HEAD_SHA,
    });

    expect(runs.map((run) => run.name)).toEqual(["build", "lint", "typecheck"]);
  });

  test("returns nothing when no run belongs to the head", () => {
    expect(resolveLatestCheckRuns({ runs: [], headSha: HEAD_SHA })).toEqual([]);
  });
});

describe("resolvePullRequestCiVerdict", () => {
  test("reports no runs when nothing ran", () => {
    expect(resolvePullRequestCiVerdict([])).toBe(PullRequestCiVerdict.NoRuns);
  });

  test.each([
    [CheckRunConclusion.Success, PullRequestCiVerdict.Passing],
    [CheckRunConclusion.Neutral, PullRequestCiVerdict.Passing],
    [CheckRunConclusion.Skipped, PullRequestCiVerdict.Passing],
    [CheckRunConclusion.Failure, PullRequestCiVerdict.Failing],
    [CheckRunConclusion.TimedOut, PullRequestCiVerdict.Failing],
    [CheckRunConclusion.Cancelled, PullRequestCiVerdict.Failing],
    [CheckRunConclusion.ActionRequired, PullRequestCiVerdict.Failing],
    [CheckRunConclusion.Stale, PullRequestCiVerdict.Failing],
  ])("reads a completed %s as %s", (conclusion, expected) => {
    expect(
      resolvePullRequestCiVerdict([view(CheckRunStatus.Completed, conclusion)]),
    ).toBe(expected);
  });

  test.each([[CheckRunStatus.Queued], [CheckRunStatus.InProgress]])(
    "reports running while any run is %s",
    (status) => {
      expect(
        resolvePullRequestCiVerdict([
          view(CheckRunStatus.Completed, CheckRunConclusion.Success),
          view(status, null),
        ]),
      ).toBe(PullRequestCiVerdict.Running);
    },
  );

  test("fails a completed run whose conclusion GitHub never stated", () => {
    expect(
      resolvePullRequestCiVerdict([view(CheckRunStatus.Completed, null)]),
    ).toBe(PullRequestCiVerdict.Failing);
  });

  test("fails when one of several runs failed", () => {
    expect(
      resolvePullRequestCiVerdict([
        view(CheckRunStatus.Completed, CheckRunConclusion.Success),
        view(CheckRunStatus.Completed, CheckRunConclusion.Failure),
      ]),
    ).toBe(PullRequestCiVerdict.Failing);
  });
});
