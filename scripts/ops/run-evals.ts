// Runs or re-runs the platform evals on one submitted assessment, then waits for
// them to settle and prints each run. Usage:
//   bun run ops:run-evals --assessment <id> [--eval <key>] [--json]
import { and, eq } from "drizzle-orm";
import { parseArgs } from "node:util";
import { env } from "@/env";
import {
  ASSESSMENT_EVAL_RERUNNABLE_STATUSES,
  ASSESSMENT_EVAL_TERMINAL_STATUSES,
} from "@/lib/constants/assessment-evals";
import {
  INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED,
  INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED,
} from "@/lib/constants/inngest-events";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { listRequestableEvalRuns } from "@/lib/helpers/assessment-evals/list-requestable-eval-runs";
import { toAssessmentEvalRunStatus } from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { db } from "@/server/db/client";
import { assessment, assessmentEvalRun } from "@/server/db/schema";
import type { AssessmentEvalRun } from "@/server/db/types";
import { inngest } from "@/server/inngest";
import { createEvalRuns } from "@/server/services/assessment-evals/create-eval-runs";
import { loadEvalOrchestrationContext } from "@/server/services/assessment-evals/load-eval-orchestration-context";
import { rerunEvalRun } from "@/server/services/assessment-evals/rerun-eval-run";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** How often the settled check re-reads the runs. */
const POLL_INTERVAL_MS = 5_000;

/** How long to wait for every run to settle before printing what there is. */
const WAIT_TIMEOUT_MS = 10 * 60_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Every run of the assessment's submitted head, in creation order. */
async function listRuns(assessmentId: string, headSha: string): Promise<AssessmentEvalRun[]> {
  return db
    .select()
    .from(assessmentEvalRun)
    .where(
      and(
        eq(assessmentEvalRun.assessmentId, assessmentId),
        eq(assessmentEvalRun.headSha, headSha),
      ),
    )
    .orderBy(assessmentEvalRun.createdAt);
}

/** Whether no run is still pending or running. */
function isSettled(rows: AssessmentEvalRun[]): boolean {
  return rows.every((row) =>
    ASSESSMENT_EVAL_TERMINAL_STATUSES.includes(toAssessmentEvalRunStatus(row.status)),
  );
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const { values } = parseArgs({
  options: {
    assessment: { type: "string" },
    eval: { type: "string" },
    json: { type: "boolean" },
  },
  strict: true,
});

const assessmentId = values.assessment;
if (assessmentId === undefined) {
  console.error("Usage: bun run ops:run-evals --assessment <id> [--eval <key>] [--json]");
  process.exit(1);
}

const evalFilter =
  values.eval === undefined
    ? null
    : (Object.values(AssessmentEval).find((entry) => entry === values.eval) ?? null);
if (values.eval !== undefined && evalFilter === null) {
  console.error(`Unknown eval "${values.eval}". One of: ${Object.values(AssessmentEval).join(", ")}`);
  process.exit(1);
}

// The Inngest client sends to the cloud unless told about a dev server, and a
// bare shell has neither the dev server URL nor a production event key.
if (process.env.INNGEST_DEV === undefined && env.INNGEST_EVENT_KEY === undefined) {
  console.warn(
    "Neither INNGEST_DEV nor INNGEST_EVENT_KEY is set. For a local stack, run with INNGEST_DEV=<dev server url>.",
  );
}

const [target] = await db
  .select({ submissionHeadSha: assessment.submissionHeadSha })
  .from(assessment)
  .where(eq(assessment.id, assessmentId))
  .limit(1);

const headSha = target?.submissionHeadSha ?? null;
if (headSha === null) {
  console.error(`Assessment ${assessmentId} does not exist or has not been submitted.`);
  process.exit(1);
}

const existing = await listRuns(assessmentId, headSha);

if (existing.length === 0) {
  await inngest.send({
    id: `evals-${assessmentId}-${headSha}`,
    name: INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED,
    data: { assessmentId, headSha },
  });
  console.log("Requested the evals for the submitted head.");
} else {
  // Re-sending the orchestration event would dedupe on its id, so evals shipped
  // after this submission are created directly; existing rows are left alone.
  const context = await loadEvalOrchestrationContext({ assessmentId, headSha });
  const created = await createEvalRuns({ context });
  const requestable = listRequestableEvalRuns({ evals: context.evals, runs: created.runs });
  if (requestable.length > 0) {
    await inngest.send(
      requestable.map((run) => ({
        id: `eval-run-${run.runId}-${run.attempt}`,
        name: INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED,
        data: {
          runId: run.runId,
          eval: run.eval,
          organizationId: created.organizationId,
          attempt: run.attempt,
        },
      })),
    );
  }

  const rerunnable = existing.filter(
    (row) =>
      (evalFilter === null || row.eval === evalFilter) &&
      ASSESSMENT_EVAL_RERUNNABLE_STATUSES.includes(toAssessmentEvalRunStatus(row.status)),
  );
  for (const row of rerunnable) {
    const rerun = await rerunEvalRun({ runId: row.id });
    console.log(`Re-running ${row.eval} as attempt ${rerun.attempt}.`);
  }
  console.log(
    `Requested ${requestable.length} pending and re-ran ${rerunnable.length} settled run(s).`,
  );
}

const deadline = Date.now() + WAIT_TIMEOUT_MS;
let runs = await listRuns(assessmentId, headSha);
while ((runs.length === 0 || !isSettled(runs)) && Date.now() < deadline) {
  await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  runs = await listRuns(assessmentId, headSha);
}

if (!isSettled(runs) || runs.length === 0) {
  console.warn("Timed out waiting for every run to settle; showing them as they stand.");
}

if (values.json === true) {
  console.log(JSON.stringify(runs, null, 2));
} else {
  console.table(
    runs.map((row) => ({
      eval: row.eval,
      status: row.status,
      attempt: row.attempt,
      level: row.level,
      model: row.modelId,
      truncated: row.wasTruncated,
      unreviewed: row.unreviewedPaths.length,
      error: row.error,
    })),
  );
}

process.exit(0);
