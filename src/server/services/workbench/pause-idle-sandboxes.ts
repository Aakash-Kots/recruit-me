import { and, eq, lt } from "drizzle-orm";
import { WORKBENCH_IDLE_PAUSE_MS } from "@/lib/constants/workbench";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { WorkbenchSandboxStatus } from "@/lib/enums/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment, assessmentSandbox } from "@/server/db/schema";
import { pauseSandbox } from "@/server/services/workbench/pause-sandbox";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PauseIdleSandboxesInput = {
  now: Date;
  database?: DbOrTransaction;
};

type PauseIdleSandboxesResult = {
  pausedCount: number;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One failing box must not strand the rest of the sweep, so each pause is caught
// individually and the next cron tick retries it.
/** Pause every running sandbox whose candidate has been idle past the window. */
export async function pauseIdleSandboxes({
  now,
  database = db,
}: PauseIdleSandboxesInput): Promise<PauseIdleSandboxesResult> {
  const idleBefore = new Date(now.getTime() - WORKBENCH_IDLE_PAUSE_MS);

  const rows = await database
    .select({ assessmentId: assessmentSandbox.assessmentId })
    .from(assessmentSandbox)
    .innerJoin(assessment, eq(assessment.id, assessmentSandbox.assessmentId))
    .where(
      and(
        eq(assessmentSandbox.status, WorkbenchSandboxStatus.Running),
        lt(assessmentSandbox.lastActiveAt, idleBefore),
        eq(assessment.status, AssessmentStatus.InProgress),
      ),
    );

  let pausedCount = 0;
  for (const row of rows) {
    try {
      await pauseSandbox({ assessmentId: row.assessmentId, database });
      pausedCount += 1;
    } catch {
      // Left running for the next tick rather than failing the whole sweep.
    }
  }

  return { pausedCount };
}
