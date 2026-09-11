import { createHash, createHmac, randomBytes } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import {
  LIVE_SANDBOX_STATUSES,
  WORKBENCH_DAEMON_PORT,
} from "@/lib/constants/workbench";
import {
  SandboxTerminationReason,
  WorkbenchSandboxStatus,
} from "@/lib/enums/workbench";
import type { DbOrTransaction } from "@/server/db/client";
import { assessmentSandbox } from "@/server/db/schema";
import type { AssessmentSandbox } from "@/server/db/types";
import { env } from "@/env";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindLiveSandboxInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

type BuildSandboxEnvsInput = {
  assessmentId: string;
  sandboxId: string;
  daemonToken: string;
};

type MarkSandboxRunningInput = {
  sandboxId: string;
  providerSandboxId: string;
  daemonUrl: string;
  daemonTokenHash: string;
  database: DbOrTransaction;
};

type MarkSandboxStateInput = {
  sandboxId: string;
  expectedStatus: WorkbenchSandboxStatus;
  database: DbOrTransaction;
};

type MarkSandboxTerminatedInput = {
  sandboxId: string;
  reason: SandboxTerminationReason;
  database: DbOrTransaction;
};

type MarkSandboxActivityInput = {
  sandboxId: string;
  database: DbOrTransaction;
};

type MarkSandboxFailedInput = {
  sandboxId: string;
  failureReason: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Not locked here: callers hold the assessment row, which is what fences two
// tabs racing to open the same workbench.
/** The one creating, running, or paused sandbox of an assessment, if it has one. */
export async function findLiveSandbox({
  assessmentId,
  database,
}: FindLiveSandboxInput): Promise<AssessmentSandbox | null> {
  const [row] = await database
    .select()
    .from(assessmentSandbox)
    .where(
      and(
        eq(assessmentSandbox.assessmentId, assessmentId),
        inArray(assessmentSandbox.status, [...LIVE_SANDBOX_STATUSES]),
      ),
    )
    .limit(1);

  return row ?? null;
}

/** A fresh secret the daemon authenticates its callers with. */
export function generateDaemonToken(): string {
  return randomBytes(32).toString("hex");
}

/** The digest stored beside a sandbox; the plaintext token is only ever injected. */
export function hashDaemonToken(daemonToken: string): string {
  return createHash("sha256").update(daemonToken).digest("hex");
}

// Passed to the daemon's own process, never to the sandbox, so the terminal the
// candidate gets in 03 does not inherit them. The access secret is derived
// rather than stored, so a leak unlocks exactly one box.
/** The environment the daemon process is started with. */
export function buildSandboxEnvs({
  assessmentId,
  sandboxId,
  daemonToken,
}: BuildSandboxEnvsInput): Record<string, string> {
  return {
    WORKBENCH_DAEMON_TOKEN: daemonToken,
    WORKBENCH_ACCESS_SECRET: createHmac("sha256", env.WORKBENCH_DAEMON_SECRET)
      .update(sandboxId)
      .digest("hex"),
    WORKBENCH_ASSESSMENT_ID: assessmentId,
    WORKBENCH_SANDBOX_ID: sandboxId,
    WORKBENCH_DAEMON_PORT: String(WORKBENCH_DAEMON_PORT),
  };
}

// Every transition is guarded on the status it expects and returns the row it
// moved, so a loser of a race gets null rather than overwriting the winner.
/** Move a sandbox to running once its daemon answers. */
export async function markSandboxRunning({
  sandboxId,
  providerSandboxId,
  daemonUrl,
  daemonTokenHash,
  database,
}: MarkSandboxRunningInput): Promise<AssessmentSandbox | null> {
  const [row] = await database
    .update(assessmentSandbox)
    .set({
      status: WorkbenchSandboxStatus.Running,
      providerSandboxId,
      daemonUrl,
      daemonTokenHash,
      lastActiveAt: new Date(),
      pausedAt: null,
    })
    .where(
      and(
        eq(assessmentSandbox.id, sandboxId),
        inArray(assessmentSandbox.status, [...LIVE_SANDBOX_STATUSES]),
      ),
    )
    .returning();

  return row ?? null;
}

/** Move a running sandbox to paused. */
export async function markSandboxPaused({
  sandboxId,
  expectedStatus,
  database,
}: MarkSandboxStateInput): Promise<AssessmentSandbox | null> {
  const [row] = await database
    .update(assessmentSandbox)
    .set({ status: WorkbenchSandboxStatus.Paused, pausedAt: new Date() })
    .where(
      and(
        eq(assessmentSandbox.id, sandboxId),
        eq(assessmentSandbox.status, expectedStatus),
      ),
    )
    .returning();

  return row ?? null;
}

/** Retire a sandbox, recording why it will never be resumed. */
export async function markSandboxTerminated({
  sandboxId,
  reason,
  database,
}: MarkSandboxTerminatedInput): Promise<AssessmentSandbox | null> {
  const [row] = await database
    .update(assessmentSandbox)
    .set({
      status: WorkbenchSandboxStatus.Terminated,
      terminationReason: reason,
      terminatedAt: new Date(),
    })
    .where(
      and(
        eq(assessmentSandbox.id, sandboxId),
        inArray(assessmentSandbox.status, [...LIVE_SANDBOX_STATUSES]),
      ),
    )
    .returning();

  return row ?? null;
}

/** Retire a sandbox that never came up, recording what went wrong. */
export async function markSandboxFailed({
  sandboxId,
  failureReason,
  database,
}: MarkSandboxFailedInput): Promise<AssessmentSandbox | null> {
  const [row] = await database
    .update(assessmentSandbox)
    .set({
      status: WorkbenchSandboxStatus.Failed,
      failureReason,
      terminatedAt: new Date(),
    })
    .where(
      and(
        eq(assessmentSandbox.id, sandboxId),
        inArray(assessmentSandbox.status, [...LIVE_SANDBOX_STATUSES]),
      ),
    )
    .returning();

  return row ?? null;
}

/** Push a sandbox's idle clock forward as the candidate works. */
export async function touchSandboxActivity({
  sandboxId,
  database,
}: MarkSandboxActivityInput): Promise<void> {
  await database
    .update(assessmentSandbox)
    .set({ lastActiveAt: new Date() })
    .where(eq(assessmentSandbox.id, sandboxId));
}
