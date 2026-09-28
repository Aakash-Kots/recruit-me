import { and, eq, inArray, lt, or } from "drizzle-orm";
import { OPEN_FOLLOW_UP_STATUSES } from "@/lib/constants/assessment-follow-ups";
import { WORKBENCH_IDLE_PAUSE_MS } from "@/lib/constants/workbench";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { SandboxPurpose, WorkbenchSandboxStatus } from "@/lib/enums/workbench";
import { toSandboxPurpose } from "@/lib/helpers/workbench/to-sandbox-purpose";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentFollowUp,
  assessmentSandbox,
} from "@/server/db/schema";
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
// individually and the next cron tick retries it. A box whose window has closed
// is left for termination rather than paused.
/** Pause every running sandbox whose candidate has been idle past the window. */
export async function pauseIdleSandboxes({
  now,
  database = db,
}: PauseIdleSandboxesInput): Promise<PauseIdleSandboxesResult> {
  const idleBefore = new Date(now.getTime() - WORKBENCH_IDLE_PAUSE_MS);

  const rows = await database
    .select({
      assessmentId: assessmentSandbox.assessmentId,
      purpose: assessmentSandbox.purpose,
    })
    .from(assessmentSandbox)
    .innerJoin(assessment, eq(assessment.id, assessmentSandbox.assessmentId))
    .leftJoin(
      assessmentFollowUp,
      eq(assessmentFollowUp.assessmentId, assessmentSandbox.assessmentId),
    )
    .where(
      and(
        eq(assessmentSandbox.status, WorkbenchSandboxStatus.Running),
        lt(assessmentSandbox.lastActiveAt, idleBefore),
        or(
          and(
            eq(assessmentSandbox.purpose, SandboxPurpose.Work),
            eq(assessment.status, AssessmentStatus.InProgress),
          ),
          and(
            eq(assessmentSandbox.purpose, SandboxPurpose.FollowUp),
            inArray(assessmentFollowUp.status, [...OPEN_FOLLOW_UP_STATUSES]),
          ),
        ),
      ),
    );

  let pausedCount = 0;
  for (const row of rows) {
    try {
      await pauseSandbox({
        assessmentId: row.assessmentId,
        purpose: toSandboxPurpose(row.purpose),
        database,
      });
      pausedCount += 1;
    } catch {
      // Left running for the next tick rather than failing the whole sweep.
    }
  }

  return { pausedCount };
}
