import { readFile, realpath } from "node:fs/promises";
import { CODE_REVIEW_ERROR_TAIL_CHARS } from "@/lib/constants/code-review";
import { EvalRunEventKind } from "@/lib/enums/assessment-evals";
import { CodeReviewSlotOutcome } from "@/lib/enums/code-review";
import { EvalRunBudgetExhaustedError } from "@/lib/errors/assessment-evals";
import {
  CodeReviewRunnerError,
  CodeReviewSlotTimedOutError,
} from "@/lib/errors/code-review";
import { renderCodeReviewScope } from "@/lib/helpers/assessment-evals/render-code-review-scope";
import { codeReviewJobSchema } from "@/lib/schemas";
import type {
  CodeReviewSlotPaths,
  CodeReviewSlotResult,
  EndedCodeReviewSlotResult,
} from "@/lib/types/code-review";
import { runGit } from "./git/run-git.ts";
import { runReviewSession } from "./opencode/run-review-session.ts";
import { writeSlotFiles } from "./output/write-slot-files.ts";
import {
  createProgressReporter,
  type ProgressReporter,
} from "./progress/create-progress-reporter.ts";
import { listReviewScope } from "./scope/list-review-scope.ts";
import { quarantineUntrustedPaths } from "./scope/quarantine-untrusted-paths.ts";
import { writeScopeDiff } from "./scope/write-scope-diff.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RunReviewSlotInput = {
  paths: CodeReviewSlotPaths;
  /** The port this slot's OpenCode server listens on. */
  port: number;
};

type ReviewSlotInput = RunReviewSlotInput & {
  reporter: ProgressReporter;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The outcome a failed review ends with, carrying the tail of what went wrong. */
function toEndedResult(error: unknown): EndedCodeReviewSlotResult {
  const message = (error instanceof Error ? error.message : String(error)).slice(
    -CODE_REVIEW_ERROR_TAIL_CHARS,
  );
  if (error instanceof CodeReviewSlotTimedOutError) {
    return { outcome: CodeReviewSlotOutcome.TimedOut, error: message };
  }
  if (error instanceof EvalRunBudgetExhaustedError) {
    return { outcome: CodeReviewSlotOutcome.BudgetExhausted, error: message };
  }
  return { outcome: CodeReviewSlotOutcome.AgentFailed, error: message };
}

// OpenCode takes its project from the working directory and has no option to
// set it, so the launcher starts the runner inside the repo and this checks it.
/** Review the slot's repo against its job, from scope to a checked answer. */
async function reviewSlot({
  paths,
  port,
  reporter,
}: ReviewSlotInput): Promise<CodeReviewSlotResult> {
  const job = codeReviewJobSchema.parse(JSON.parse(await readFile(paths.jobFile, "utf8")));
  const repo = await realpath(paths.repo);
  if ((await realpath(process.cwd())) !== repo) {
    throw new CodeReviewRunnerError(`The runner must start in ${repo}`);
  }
  if (!Bun.env.REVIEW_PROXY_URL || !Bun.env.REVIEW_RUN_TOKEN) {
    throw new CodeReviewRunnerError("The model proxy URL or run token is missing");
  }

  const scope = await listReviewScope({ repo, baselineSha: job.baselineSha });
  reporter.report({
    kind: EvalRunEventKind.ScopeListed,
    scopeCount: scope.scopePaths.length,
    diffCount: scope.diffPaths.length,
  });
  if (scope.scopePaths.length === 0) {
    return { outcome: CodeReviewSlotOutcome.NotReviewable, error: null };
  }
  const quarantinedPaths = await quarantineUntrustedPaths({
    repo,
    quarantine: paths.quarantine,
  });
  await writeScopeDiff({ repo, baselineSha: job.baselineSha, diffPaths: scope.diffPaths });
  const mergeBaseSha = (
    await runGit({ args: ["merge-base", job.baselineSha, "HEAD"], cwd: repo })
  ).trim();

  const session = await runReviewSession({
    repo,
    systemFile: paths.systemFile,
    port,
    job,
    userPrompt: [
      job.userPrompt,
      "",
      renderCodeReviewScope({
        scopePaths: scope.scopePaths,
        ignoredPaths: scope.ignoredPaths,
        quarantinedPaths,
      }),
    ].join("\n"),
    scope,
    reporter,
  });

  return {
    outcome: CodeReviewSlotOutcome.Completed,
    report: {
      output: session.output,
      attempts: session.attempts,
      steps: session.steps,
      wasCapped: session.wasCapped,
      openedPaths: session.openedPaths,
      scopePaths: scope.scopePaths,
      mergeBaseSha,
    },
    citedFiles: session.citedFiles,
  };
}

// Progress is closed before the outcome is written: the server revokes the run's
// token once it reads the outcome, and anything still queued then is lost.
/** Run one review slot to the end; never throws past its outcome, which it always writes. */
export async function runReviewSlot(input: RunReviewSlotInput): Promise<CodeReviewSlotOutcome> {
  const reporter = createProgressReporter({
    url: Bun.env.REVIEW_EVENTS_URL,
    token: Bun.env.REVIEW_RUN_TOKEN,
  });
  const result = await reviewSlot({ ...input, reporter }).catch((error: unknown) => {
    console.error("[reviewer-runner] review failed:", error);
    return toEndedResult(error);
  });
  reporter.report({ kind: EvalRunEventKind.Finished, outcome: result.outcome });
  await reporter.close();
  await writeSlotFiles({ paths: input.paths, result });
  return result.outcome;
}
