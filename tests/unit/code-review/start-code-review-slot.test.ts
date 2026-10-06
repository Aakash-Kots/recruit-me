import { beforeEach, describe, expect, test, vi } from "vitest";
import { CODE_EVAL_PROFILES } from "@/lib/constants/code-eval-profiles";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { CodeTaskType } from "@/lib/enums/assessments";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import {
  CodeReviewBaselineMissingError,
  CodeReviewCloneUnavailableError,
  ReviewSandboxError,
} from "@/lib/errors/code-review";
import { buildCodeReviewSlotPaths } from "@/lib/helpers/code-review/build-code-review-slot-paths";
import type {
  CodeTaskReferenceSnapshot,
  SuccessCriterionSnapshot,
} from "@/lib/schemas";
import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import type {
  ReviewSandbox,
  ReviewSandboxCommand,
  ReviewSandboxCommandResult,
  ReviewSandboxFileWrite,
} from "@/lib/types/code-review";
import {
  RecordedOperation,
  createRecordingDatabase,
} from "../_recording-database";

const findAssessmentGithubContext = vi.fn();
const createInstallationToken = vi.fn();
const mintEvalRunToken = vi.fn();

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/env", () => ({
  env: { WORKBENCH_API_PUBLIC_URL: "https://api.test/" },
}));
vi.mock("@/server/services/assessments/helpers", () => ({
  findAssessmentGithubContext,
}));
vi.mock("@/server/github/app-auth", () => ({ createInstallationToken }));
vi.mock("@/server/services/assessment-evals/mint-eval-run-token", () => ({
  mintEvalRunToken,
}));

const { startCodeReviewSlot } = await import(
  "@/server/services/code-review/start-code-review-slot"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PinnedCodeTask = {
  codeTaskType: CodeTaskType | null;
  codeTaskReference: CodeTaskReferenceSnapshot | null;
};

type RecordingSandbox = {
  sandbox: ReviewSandbox;
  runs: ReviewSandboxCommand[];
  launches: ReviewSandboxCommand[];
  writes: ReviewSandboxFileWrite[];
};

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const GITHUB_TOKEN = "ghs_secretinstallationtoken";
const RUN_TOKEN = "f".repeat(64);
const BASELINE_SHA = "a".repeat(40);

const RUN: ClaimedEvalRun = {
  runId: "run_1",
  assessmentId: "asmt_1",
  organizationId: "org_1",
  eval: AssessmentEval.Code,
  headSha: "b".repeat(40),
  attempt: 2,
};

const UNTYPED_TASK: PinnedCodeTask = {
  codeTaskType: null,
  codeTaskReference: null,
};

const OK: ReviewSandboxCommandResult = { exitCode: 0, stdout: "", stderr: "" };

/** A review VM that records every call and answers the clone with `clone`. */
function recordingSandbox(
  clone: ReviewSandboxCommandResult = OK,
): RecordingSandbox {
  const runs: ReviewSandboxCommand[] = [];
  const launches: ReviewSandboxCommand[] = [];
  const writes: ReviewSandboxFileWrite[] = [];
  const sandbox: ReviewSandbox = {
    providerSandboxId: "sbx_1",
    run: async (command) => {
      runs.push(command);
      return command.command.includes("clone.sh") ? clone : OK;
    },
    launch: async (command) => {
      launches.push(command);
    },
    writeFile: async (file) => {
      writes.push(file);
    },
    readFile: async () => null,
    kill: async () => undefined,
  };
  return { sandbox, runs, launches, writes };
}

function briefDatabase(
  successCriteria: SuccessCriterionSnapshot | null = null,
  pinnedCodeTask: PinnedCodeTask = UNTYPED_TASK,
) {
  return createRecordingDatabase((query) =>
    query.operation === RecordedOperation.Select
      ? [
          {
            successCriteria,
            title: "Build a queue",
            body: "Bound it.",
            stackTags: ["TypeScript"],
            expectedHours: 2,
            roleName: "Backend Engineer",
            format: "timed",
            timeLimitMinutes: 90,
            startedAt: new Date("2026-09-30T10:00:00Z"),
            submittedAt: new Date("2026-09-30T11:30:00Z"),
            collectionReason: "time_expired",
            kind: "code",
            environment: "local",
            aiKeyProviders: ["anthropic"],
            ...pinnedCodeTask,
          },
        ]
      : [],
  );
}

function githubContext(baselineSha: string | null) {
  return {
    repository: { fullName: "acme/candidate-repo", baselineSha },
    installationId: 42,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

beforeEach(() => {
  findAssessmentGithubContext
    .mockReset()
    .mockResolvedValue(githubContext(BASELINE_SHA));
  createInstallationToken.mockReset().mockResolvedValue(GITHUB_TOKEN);
  mintEvalRunToken.mockReset().mockResolvedValue(RUN_TOKEN);
});

describe("startCodeReviewSlot", () => {
  test("clones as the slot user, writes the job and launches the runner", async () => {
    const recording = recordingSandbox();
    const database = briefDatabase();

    const started = await startCodeReviewSlot({
      sandbox: recording.sandbox,
      run: RUN,
      slotIndex: 1,
      database: database.database,
    });

    const paths = buildCodeReviewSlotPaths(1);
    expect(started).toEqual({ runId: "run_1", attempt: 2, slotIndex: 1 });
    expect(recording.writes.map((write) => write.path)).toEqual([
      paths.systemFile,
      paths.jobFile,
    ]);
    expect(recording.writes.every((write) => write.user === "reviewer1")).toBe(
      true,
    );
    expect(recording.launches[0]?.cwd).toBe(paths.repo);
    expect(recording.launches[0]?.command).toContain("sudo -u reviewer1");
    expect(recording.launches[0]?.envs?.REVIEW_PROXY_URL).toMatch(
      /^https:\/\/api\.test\/[^/]/,
    );
    expect(database.queries().at(-1)?.set).toEqual({
      providerSandboxId: "sbx_1",
    });
  });

  test("the job carries the attempt's conditions and no answer schema", async () => {
    const recording = recordingSandbox();

    await startCodeReviewSlot({
      sandbox: recording.sandbox,
      run: RUN,
      slotIndex: 0,
      database: briefDatabase().database,
    });

    const paths = buildCodeReviewSlotPaths(0);
    const jobWrite = recording.writes.find(
      (write) => write.path === paths.jobFile,
    );
    const job: unknown = JSON.parse(jobWrite?.content ?? "{}");
    expect(job).not.toHaveProperty("outputJsonSchema");
    expect(job).toHaveProperty(
      "userPrompt",
      expect.stringContaining(
        "Format: Timed, 90-minute limit. They used 1h 30m.",
      ),
    );
    expect(job).toHaveProperty(
      "userPrompt",
      expect.stringContaining("The company gave them AI model keys."),
    );
  });

  test("the job names the pinned criterion ids and the prompt lists them", async () => {
    const recording = recordingSandbox();

    await startCodeReviewSlot({
      sandbox: recording.sandbox,
      run: RUN,
      slotIndex: 0,
      database: briefDatabase([
        {
          id: "C1",
          text: "Refuses work over the limit.",
          priority: SuccessCriterionPriority.Must,
        },
        {
          id: "C2",
          text: "Jobs retry.",
          priority: SuccessCriterionPriority.Should,
        },
      ]).database,
    });

    const paths = buildCodeReviewSlotPaths(0);
    const job: unknown = JSON.parse(
      recording.writes.find((write) => write.path === paths.jobFile)?.content ??
        "{}",
    );
    const system = recording.writes.find(
      (write) => write.path === paths.systemFile,
    )?.content;
    expect(job).toHaveProperty("criterionIds", ["C1", "C2"]);
    expect(system).toContain("[C1] (must) Refuses work over the limit.");
  });

  test("the job names no criteria when none were pinned", async () => {
    const recording = recordingSandbox();

    await startCodeReviewSlot({
      sandbox: recording.sandbox,
      run: RUN,
      slotIndex: 0,
      database: briefDatabase().database,
    });

    const paths = buildCodeReviewSlotPaths(0);
    const job: unknown = JSON.parse(
      recording.writes.find((write) => write.path === paths.jobFile)?.content ??
        "{}",
    );
    expect(job).toHaveProperty("criterionIds", []);
  });

  test.each([
    [null, CodeTaskType.General],
    [CodeTaskType.BugFix, CodeTaskType.BugFix],
  ])(
    "the job names the %s attempt's profile dimensions",
    async (codeTaskType, profileType) => {
      const recording = recordingSandbox();

      await startCodeReviewSlot({
        sandbox: recording.sandbox,
        run: RUN,
        slotIndex: 0,
        database: briefDatabase(null, { ...UNTYPED_TASK, codeTaskType })
          .database,
      });

      const paths = buildCodeReviewSlotPaths(0);
      const job: unknown = JSON.parse(
        recording.writes.find((write) => write.path === paths.jobFile)
          ?.content ?? "{}",
      );
      expect(job).toHaveProperty(
        "dimensionKeys",
        CODE_EVAL_PROFILES[profileType].dimensions.map(({ key }) => key),
      );
    },
  );

  test("the prompt carries the pinned task type and its grader reference", async () => {
    const recording = recordingSandbox();

    await startCodeReviewSlot({
      sandbox: recording.sandbox,
      run: RUN,
      slotIndex: 0,
      database: briefDatabase(null, {
        codeTaskType: CodeTaskType.BugFix,
        codeTaskReference: {
          type: CodeTaskType.BugFix,
          bugs: [
            {
              id: "B1",
              symptom: "Jobs run twice",
              rootCause: "The ack happens after the handler",
              location: "src/queue.ts",
              reproCommand: "",
            },
          ],
        },
      }).database,
    });

    const system = recording.writes.find(
      (write) => write.path === buildCodeReviewSlotPaths(0).systemFile,
    )?.content;
    expect(system).toContain("<reference>");
    expect(system).toContain("The ack happens after the handler");
  });

  test("an untyped attempt's prompt has no reference", async () => {
    const recording = recordingSandbox();

    await startCodeReviewSlot({
      sandbox: recording.sandbox,
      run: RUN,
      slotIndex: 0,
      database: briefDatabase().database,
    });

    const system = recording.writes.find(
      (write) => write.path === buildCodeReviewSlotPaths(0).systemFile,
    )?.content;
    expect(system).not.toContain("<reference>");
  });

  test("the GitHub token rides only the clone's env", async () => {
    const recording = recordingSandbox();

    await startCodeReviewSlot({
      sandbox: recording.sandbox,
      run: RUN,
      slotIndex: 0,
      database: briefDatabase().database,
    });

    const encoded = Buffer.from(`x-access-token:${GITHUB_TOKEN}`).toString(
      "base64",
    );
    const clone = recording.runs.find((run) =>
      run.command.includes("clone.sh"),
    );
    expect(clone?.envs?.GIT_CONFIG_VALUE_0).toContain(encoded);
    const everywhereElse = [
      ...recording.runs.map((run) => run.command),
      ...recording.launches.map(
        (launch) => `${launch.command}${JSON.stringify(launch.envs)}`,
      ),
      ...recording.writes.map((write) => write.content),
    ].join("\n");
    expect(everywhereElse).not.toContain(GITHUB_TOKEN);
    expect(everywhereElse).not.toContain(encoded);
  });

  test("the run token rides only the launch's env", async () => {
    const recording = recordingSandbox();

    await startCodeReviewSlot({
      sandbox: recording.sandbox,
      run: RUN,
      slotIndex: 0,
      database: briefDatabase().database,
    });

    expect(recording.launches[0]?.envs?.REVIEW_RUN_TOKEN).toBe(RUN_TOKEN);
    const everywhereElse = [
      ...recording.runs.map(
        (run) => `${run.command}${JSON.stringify(run.envs ?? {})}`,
      ),
      ...recording.launches.map((launch) => launch.command),
      ...recording.writes.map((write) => write.content),
    ].join("\n");
    expect(everywhereElse).not.toContain(RUN_TOKEN);
  });

  test("a submission GitHub no longer has cannot be cloned, and says so", async () => {
    const recording = recordingSandbox({
      exitCode: 128,
      stdout: "",
      stderr: "fatal: remote error: upload-pack: not our ref bbbb",
    });

    await expect(
      startCodeReviewSlot({
        sandbox: recording.sandbox,
        run: RUN,
        slotIndex: 0,
        database: briefDatabase().database,
      }),
    ).rejects.toBeInstanceOf(CodeReviewCloneUnavailableError);
    expect(recording.launches).toEqual([]);
  });

  test("any other clone failure is a sandbox failure", async () => {
    const recording = recordingSandbox({
      exitCode: 1,
      stdout: "",
      stderr: "disk full",
    });

    await expect(
      startCodeReviewSlot({
        sandbox: recording.sandbox,
        run: RUN,
        slotIndex: 0,
        database: briefDatabase().database,
      }),
    ).rejects.toBeInstanceOf(ReviewSandboxError);
  });

  test("a repository with no baseline is refused before any VM work", async () => {
    findAssessmentGithubContext.mockResolvedValue(githubContext(null));
    const recording = recordingSandbox();

    await expect(
      startCodeReviewSlot({
        sandbox: recording.sandbox,
        run: RUN,
        slotIndex: 0,
        database: briefDatabase().database,
      }),
    ).rejects.toBeInstanceOf(CodeReviewBaselineMissingError);
    expect(recording.runs).toEqual([]);
  });
});
