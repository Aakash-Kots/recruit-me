import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, statSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CodeReviewSlotOutcome } from "@/lib/enums/code-review";
import { buildCodeReviewSlotPaths } from "@/lib/helpers/code-review/build-code-review-slot-paths";
import { codeReviewSlotOutcomeFileSchema } from "@/lib/schemas";
import type { CodeReviewSlotPaths } from "@/lib/types/code-review";
import { writeSlotFiles } from "../write-slot-files.ts";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

let root = "";
let paths: CodeReviewSlotPaths;

async function readOutcome(): Promise<unknown> {
  return JSON.parse(await readFile(paths.outcomeFile, "utf8"));
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "reviewer-output-"));
  paths = buildCodeReviewSlotPaths(0, root);
  await mkdir(paths.out, { recursive: true });
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("writeSlotFiles", () => {
  test("writes the report and cited files, then the outcome last", async () => {
    await writeSlotFiles({
      paths,
      result: {
        outcome: CodeReviewSlotOutcome.Completed,
        report: {
          output: { level: "meets" },
          attempts: 1,
          steps: 12,
          wasCapped: false,
          openedPaths: ["src/app.ts"],
          scopePaths: ["src/app.ts"],
          mergeBaseSha: "abc123",
        },
        citedFiles: { "src/app.ts": { content: "x\n", changedRanges: [{ start: 1, end: 1 }] } },
      },
    });

    const outcome = codeReviewSlotOutcomeFileSchema.parse(await readOutcome());
    expect(outcome.outcome).toBe(CodeReviewSlotOutcome.Completed);
    expect(outcome.error).toBeNull();
    const outcomeWrittenAt = statSync(paths.outcomeFile, { bigint: true }).mtimeNs;
    expect(statSync(paths.reportFile, { bigint: true }).mtimeNs).toBeLessThanOrEqual(outcomeWrittenAt);
    expect(statSync(paths.citedFilesFile, { bigint: true }).mtimeNs).toBeLessThanOrEqual(outcomeWrittenAt);
    expect(existsSync(`${paths.outcomeFile}.tmp`)).toBe(false);
  });

  test("writes only the outcome and its error when the slot ended without an answer", async () => {
    await writeSlotFiles({
      paths,
      result: { outcome: CodeReviewSlotOutcome.BudgetExhausted, error: "budget spent" },
    });

    const outcome = codeReviewSlotOutcomeFileSchema.parse(await readOutcome());
    expect(outcome).toMatchObject({
      outcome: CodeReviewSlotOutcome.BudgetExhausted,
      error: "budget spent",
    });
    expect(existsSync(paths.reportFile)).toBe(false);
    expect(existsSync(paths.citedFilesFile)).toBe(false);
  });
});
