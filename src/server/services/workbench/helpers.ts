import { createHash, createHmac, randomBytes } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import {
  LIVE_SANDBOX_STATUSES,
  WORKBENCH_DAEMON_PORT,
  WORKBENCH_FINAL_DIFF_PATH,
  WORKBENCH_FINAL_DIFF_TIMEOUT_MS,
  WORKBENCH_SYSTEM_ACTOR_ID,
} from "@/lib/constants/workbench";
import {
  SandboxTerminationReason,
  WorkbenchSandboxStatus,
} from "@/lib/enums/workbench";
import {
  FollowUpFinalDiffError,
  SandboxConfigurationError,
} from "@/lib/errors/workbench";
import { mintWorkbenchAccessToken } from "@/lib/helpers/workbench/workbench-access-token";
import {
  daemonFinalDiffResponseSchema,
  type DaemonFinalDiff,
} from "@/lib/schemas";
import type { MintedWorkbenchAccessToken } from "@/lib/types/workbench";
import { type DbOrTransaction } from "@/server/db/client";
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

type MintSandboxAccessTokenInput = {
  assessmentId: string;
  sandboxId: string;
  userId: string;
};

type RequestDaemonFinalDiffInput = {
  sandbox: AssessmentSandbox;
  /** The daemon URL the box answered on, which a resume may have just changed. */
  daemonUrl: string;
};

type MarkSandboxRunningInput = {
  sandboxId: string;
  providerSandboxId: string;
  daemonUrl: string;
  daemonTokenHash: string;
  expectedStatus: WorkbenchSandboxStatus;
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

// Derived rather than stored, so a leaked secret unlocks exactly one box and
// the root secret can be rotated without touching any row.
/** The per-sandbox secret both the access token and the daemon are keyed on. */
export function deriveSandboxAccessSecret(sandboxId: string): string {
  return createHmac("sha256", env.WORKBENCH_DAEMON_SECRET)
    .update(sandboxId)
    .digest("hex");
}

/** The short-lived credential the browser presents at the daemon's socket upgrade. */
export async function mintSandboxAccessToken({
  assessmentId,
  sandboxId,
  userId,
}: MintSandboxAccessTokenInput): Promise<MintedWorkbenchAccessToken> {
  return mintWorkbenchAccessToken({
    assessmentId,
    sandboxId,
    userId,
    accessSecret: deriveSandboxAccessSecret(sandboxId),
  });
}

// Throws rather than logging: the patch is the only record of the edits, so a
// failure has to reach the caller.
/** Ask a follow-up sandbox's daemon for every edit made since the submitted commit. */
export async function requestDaemonFinalDiff({
  sandbox,
  daemonUrl,
}: RequestDaemonFinalDiffInput): Promise<DaemonFinalDiff> {
  const minted = await mintSandboxAccessToken({
    assessmentId: sandbox.assessmentId,
    sandboxId: sandbox.id,
    userId: WORKBENCH_SYSTEM_ACTOR_ID,
  });

  const response = await fetch(`${daemonUrl}${WORKBENCH_FINAL_DIFF_PATH}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${minted.token}` },
    signal: AbortSignal.timeout(WORKBENCH_FINAL_DIFF_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new FollowUpFinalDiffError(
      `The daemon answered ${response.status} for the final diff`,
    );
  }

  const parsed = daemonFinalDiffResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new FollowUpFinalDiffError("The daemon's final diff was malformed");
  }
  return parsed.data.data;
}

// Passed to the daemon's own process, never to the sandbox, so the terminal the
// candidate gets in 03b does not inherit them.
/** The environment the daemon process is started with. */
export function buildSandboxEnvs({
  assessmentId,
  sandboxId,
  daemonToken,
}: BuildSandboxEnvsInput): Record<string, string> {
  // Checked at create rather than at clone: a dev stack with no public URL
  // should fail while the candidate is still looking at a spinner.
  if (env.WORKBENCH_API_PUBLIC_URL === undefined) {
    throw new SandboxConfigurationError(
      "WORKBENCH_API_PUBLIC_URL is not set, so the sandbox cannot reach the API",
    );
  }

  return {
    WORKBENCH_DAEMON_TOKEN: daemonToken,
    WORKBENCH_ACCESS_SECRET: deriveSandboxAccessSecret(sandboxId),
    WORKBENCH_ASSESSMENT_ID: assessmentId,
    WORKBENCH_SANDBOX_ID: sandboxId,
    WORKBENCH_DAEMON_PORT: String(WORKBENCH_DAEMON_PORT),
    WORKBENCH_API_PUBLIC_URL: env.WORKBENCH_API_PUBLIC_URL,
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
  expectedStatus,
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
        eq(assessmentSandbox.status, expectedStatus),
      ),
    )
    .returning();
  if (!row) {
    console.error(
      `[workbench] markSandboxRunning NO-OP: sandbox ${sandboxId} was not in expected status "${expectedStatus}" — hash not written, its daemon will 401 on /bootstrap`,
    );
    return null;
  }

  console.log(
    `[workbench] markSandboxRunning: sandbox ${sandboxId} "${expectedStatus}" -> running, daemon_token_hash written`,
  );
  return row;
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
