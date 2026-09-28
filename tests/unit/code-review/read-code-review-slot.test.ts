import { describe, expect, test } from "vitest";
import { CodeReviewSlotOutcome } from "@/lib/enums/code-review";
import { buildCodeReviewSlotPaths } from "@/lib/helpers/code-review/build-code-review-slot-paths";
import type { ReviewSandbox } from "@/lib/types/code-review";
import { readCodeReviewSlot } from "@/server/services/code-review/read-code-review-slot";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const PATHS = buildCodeReviewSlotPaths(2);

const FINISHED_AT = "2026-09-28T12:00:00.000Z";

const REPORT = {
  output: { level: 3 },
  attempts: 1,
  steps: 4,
  wasCapped: false,
  openedPaths: ["src/a.ts"],
  scopePaths: ["src/a.ts"],
  mergeBaseSha: "c".repeat(40),
};

/** A review VM whose only files are `files`, by path. */
function sandboxWith(files: Record<string, string>): ReviewSandbox {
  const unused = () => Promise.reject(new Error("not used"));
  return {
    providerSandboxId: "sbx_1",
    run: unused,
    launch: unused,
    writeFile: unused,
    readFile: async (path) => files[path] ?? null,
    kill: unused,
  };
}

function outcomeOf(outcome: CodeReviewSlotOutcome, error: string | null = null): string {
  return JSON.stringify({ outcome, error, finishedAt: FINISHED_AT });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readCodeReviewSlot", () => {
  test("a slot with no outcome file is still running", async () => {
    const result = await readCodeReviewSlot({ sandbox: sandboxWith({}), slotIndex: 2 });

    expect(result).toBeNull();
  });

  test("an outcome file that is not JSON is an agent failure", async () => {
    const sandbox = sandboxWith({ [PATHS.outcomeFile]: "{not json" });

    const result = await readCodeReviewSlot({ sandbox, slotIndex: 2 });

    expect(result?.outcome).toBe(CodeReviewSlotOutcome.AgentFailed);
  });

  test("a completed outcome with no report is an agent failure", async () => {
    const sandbox = sandboxWith({
      [PATHS.outcomeFile]: outcomeOf(CodeReviewSlotOutcome.Completed),
      [PATHS.citedFilesFile]: "{}",
    });

    const result = await readCodeReviewSlot({ sandbox, slotIndex: 2 });

    expect(result).toEqual({
      outcome: CodeReviewSlotOutcome.AgentFailed,
      error: "The slot's report was unreadable",
    });
  });

  test("a completed outcome carries its report and cited files", async () => {
    const citedFiles = { "src/a.ts": { content: "a\n", changedRanges: [{ start: 1, end: 1 }] } };
    const sandbox = sandboxWith({
      [PATHS.outcomeFile]: outcomeOf(CodeReviewSlotOutcome.Completed),
      [PATHS.reportFile]: JSON.stringify(REPORT),
      [PATHS.citedFilesFile]: JSON.stringify(citedFiles),
    });

    const result = await readCodeReviewSlot({ sandbox, slotIndex: 2 });

    expect(result).toEqual({
      outcome: CodeReviewSlotOutcome.Completed,
      report: REPORT,
      citedFiles,
    });
  });

  test("an ended outcome passes its error through", async () => {
    const sandbox = sandboxWith({
      [PATHS.outcomeFile]: outcomeOf(CodeReviewSlotOutcome.BudgetExhausted, "402"),
    });

    const result = await readCodeReviewSlot({ sandbox, slotIndex: 2 });

    expect(result).toEqual({ outcome: CodeReviewSlotOutcome.BudgetExhausted, error: "402" });
  });
});
