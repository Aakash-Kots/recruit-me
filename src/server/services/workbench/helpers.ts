import { createHash, createHmac, randomBytes } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import {
  LIVE_SANDBOX_STATUSES,
  WORKBENCH_DAEMON_PORT,
  WORKBENCH_DEFAULT_WORKTREE_SLUG,
  WORKBENCH_PREPARE_PAUSE_PATH,
  WORKBENCH_PREPARE_PAUSE_TIMEOUT_MS,
  WORKBENCH_SYSTEM_ACTOR_ID,
} from "@/lib/constants/workbench";
import {
  AssessmentSessionEventKind,
  SandboxTerminationReason,
  WorkbenchSandboxStatus,
} from "@/lib/enums/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { SandboxConfigurationError } from "@/lib/errors/workbench";
import { toAgentCredentialStatus } from "@/lib/helpers/workbench/to-agent-credential-status";
import { toAgentProviderKind } from "@/lib/helpers/workbench/to-agent-provider-kind";
import { toAgentSessionStatus } from "@/lib/helpers/workbench/to-agent-session-status";
import { mintWorkbenchAccessToken } from "@/lib/helpers/workbench/workbench-access-token";
import type { WorkbenchWorktree } from "@/lib/schemas";
import type {
  AgentCredentialView,
  AgentSessionView,
  MintedWorkbenchAccessToken,
  ServerSessionEventFact,
} from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentAgentSession,
  assessmentSandbox,
  assessmentWorktree,
} from "@/server/db/schema";
import type {
  AssessmentAgentSession,
  AssessmentSandbox,
  AssessmentWorktree,
  CandidateAgentCredential,
} from "@/server/db/types";
import { findAssessmentForCandidate } from "@/server/services/assessments/helpers";
import { recordServerSessionEvent } from "@/server/services/workbench/record-server-session-event";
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
  /** The candidate's decrypted agent token, when they have connected one. */
  agentToken?: string;
};

type ResolveCandidateProfileForSandboxInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

type MintSandboxAccessTokenInput = {
  assessmentId: string;
  sandboxId: string;
  userId: string;
};

type RequestDaemonPreparePauseInput = {
  sandbox: AssessmentSandbox;
};

type RunningSandboxEvent = Extract<
  ServerSessionEventFact,
  {
    kind:
      | AssessmentSessionEventKind.SandboxCreated
      | AssessmentSessionEventKind.SandboxResumed;
  }
>;

type MarkSandboxRunningInput = {
  sandboxId: string;
  providerSandboxId: string;
  daemonUrl: string;
  daemonTokenHash: string;
  expectedStatus: WorkbenchSandboxStatus;
  /** Whether this is a first boot or a resume, for the session record. */
  event: RunningSandboxEvent;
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

type FindAgentSessionForCandidateInput = {
  userId: string;
  agentSessionId: string;
  database: DbOrTransaction;
};

type FindWorktreeForCandidateInput = {
  userId: string;
  worktreeId: string;
  database: DbOrTransaction;
};

type ResolveUniqueWorktreeSlugInput = {
  assessmentId: string;
  baseSlug: string;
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

// Best-effort and short: the commits survive E2B's snapshot and push on resume,
// so a slow or dead daemon must never hold up the pause it was asked to prepare.
/** Ask a sandbox's daemon to push every branch before it is paused. */
export async function requestDaemonPreparePause({
  sandbox,
}: RequestDaemonPreparePauseInput): Promise<void> {
  if (sandbox.daemonUrl === null) return;

  const minted = await mintSandboxAccessToken({
    assessmentId: sandbox.assessmentId,
    sandboxId: sandbox.id,
    userId: WORKBENCH_SYSTEM_ACTOR_ID,
  });

  try {
    await fetch(`${sandbox.daemonUrl}${WORKBENCH_PREPARE_PAUSE_PATH}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${minted.token}` },
      signal: AbortSignal.timeout(WORKBENCH_PREPARE_PAUSE_TIMEOUT_MS),
    });
  } catch (error) {
    console.error("[workbench] prepare-pause failed", sandbox.id, error);
  }
}

// Passed to the daemon's own process, never to the sandbox, so the terminal the
// candidate gets in 03b does not inherit them.
/** The environment the daemon process is started with. */
export function buildSandboxEnvs({
  assessmentId,
  sandboxId,
  daemonToken,
  agentToken,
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
    // Lives only in the daemon process env, so the candidate's own shell in 03b
    // never inherits it; the daemon reads it at boot into its credential store.
    ...(agentToken === undefined
      ? {}
      : { CLAUDE_CODE_OAUTH_TOKEN: agentToken }),
  };
}

// The daemon proves its assessment through sandbox-auth, so the candidate is
// resolved from that assessment rather than trusted from the request body.
/** The candidate profile that owns an authenticated sandbox's assessment. */
export async function resolveCandidateProfileForSandbox({
  assessmentId,
  database = dbRead,
}: ResolveCandidateProfileForSandboxInput): Promise<string> {
  const [row] = await database
    .select({ candidateProfileId: assessment.candidateProfileId })
    .from(assessment)
    .where(eq(assessment.id, assessmentId))
    .limit(1);
  if (!row) throw new AssessmentNotFoundError();
  return row.candidateProfileId;
}

// The session names its assessment, and the candidate join on that assessment
// is the authorization: a candidate reaches only their own sessions.
/** One agent session a candidate owns, or null when it is not theirs. */
export async function findAgentSessionForCandidate({
  userId,
  agentSessionId,
  database,
}: FindAgentSessionForCandidateInput): Promise<AssessmentAgentSession | null> {
  const [row] = await database
    .select()
    .from(assessmentAgentSession)
    .where(eq(assessmentAgentSession.id, agentSessionId))
    .limit(1);
  if (!row) return null;

  const owned = await findAssessmentForCandidate({
    userId,
    assessmentId: row.assessmentId,
    database,
  });
  return owned ? row : null;
}

// The worktree names its assessment, and the candidate join on that assessment
// is the authorization: a candidate reaches only their own worktrees.
/** One worktree a candidate owns, or null when it is not theirs. */
export async function findWorktreeForCandidate({
  userId,
  worktreeId,
  database,
}: FindWorktreeForCandidateInput): Promise<AssessmentWorktree | null> {
  const [row] = await database
    .select()
    .from(assessmentWorktree)
    .where(eq(assessmentWorktree.id, worktreeId))
    .limit(1);
  if (!row) return null;

  const owned = await findAssessmentForCandidate({
    userId,
    assessmentId: row.assessmentId,
    database,
  });
  return owned ? row : null;
}

// Deleted rows still count: their remote branch outlives the worktree, so
// reusing the slug would collide with an existing branch on the next push.
/** A base slug made unique across every row of the assessment, suffixing `-2`, `-3`, … */
export async function resolveUniqueWorktreeSlug({
  assessmentId,
  baseSlug,
  database,
}: ResolveUniqueWorktreeSlugInput): Promise<string> {
  const rows = await database
    .select({ slug: assessmentWorktree.slug })
    .from(assessmentWorktree)
    .where(eq(assessmentWorktree.assessmentId, assessmentId));

  const taken = new Set<string>([
    WORKBENCH_DEFAULT_WORKTREE_SLUG,
    ...rows.map((row) => row.slug),
  ]);
  if (!taken.has(baseSlug)) return baseSlug;

  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${baseSlug}-${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Project a stored worktree row to the shape both the daemon and browser read. */
export function toWorkbenchWorktree(row: AssessmentWorktree): WorkbenchWorktree {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    branchName: row.branchName,
    path: row.path,
    isDefault: row.isDefault,
    createdFromSha: row.createdFromSha,
  };
}

/** Project a stored credential row to the token-free view UI and routes see. */
export function toAgentCredentialView(
  row: CandidateAgentCredential,
): AgentCredentialView {
  return {
    provider: toAgentProviderKind(row.provider),
    status: toAgentCredentialStatus(row.status),
    tokenHint: row.tokenHint,
    connectedAt: row.connectedAt,
    lastVerifiedAt: row.lastVerifiedAt,
  };
}

/** Project a stored agent session row to the view actions and loaders return. */
export function toAgentSessionView(
  row: AssessmentAgentSession,
): AgentSessionView {
  return {
    id: row.id,
    worktreeId: row.worktreeId,
    provider: toAgentProviderKind(row.provider),
    providerSessionId: row.providerSessionId,
    title: row.title,
    status: toAgentSessionStatus(row.status),
    turnCount: row.turnCount,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    reportedCostNanoUsd: row.reportedCostNanoUsd,
    lastMessageAt: row.lastMessageAt,
    closedAt: row.closedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// Every transition is guarded on the status it expects and returns the row it
// moved, so a loser of a race gets null rather than overwriting the winner. Only
// the winner records the session event, in the same transaction as the move.
/** Move a sandbox to running once its daemon answers. */
export async function markSandboxRunning({
  sandboxId,
  providerSandboxId,
  daemonUrl,
  daemonTokenHash,
  expectedStatus,
  event,
  database,
}: MarkSandboxRunningInput): Promise<AssessmentSandbox | null> {
  return database.transaction(async (transaction) => {
    const [row] = await transaction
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
    await recordServerSessionEvent({
      assessmentId: row.assessmentId,
      sandboxId: row.id,
      event,
      database: transaction,
    });
    return row;
  });
}

/** Move a running sandbox to paused. */
export async function markSandboxPaused({
  sandboxId,
  expectedStatus,
  database,
}: MarkSandboxStateInput): Promise<AssessmentSandbox | null> {
  return database.transaction(async (transaction) => {
    const pausedAt = new Date();
    const [row] = await transaction
      .update(assessmentSandbox)
      .set({ status: WorkbenchSandboxStatus.Paused, pausedAt })
      .where(
        and(
          eq(assessmentSandbox.id, sandboxId),
          eq(assessmentSandbox.status, expectedStatus),
        ),
      )
      .returning();
    if (!row) return null;

    await recordServerSessionEvent({
      assessmentId: row.assessmentId,
      sandboxId: row.id,
      event: {
        kind: AssessmentSessionEventKind.SandboxPaused,
        payload: {
          idleMs: Math.max(0, pausedAt.getTime() - row.lastActiveAt.getTime()),
        },
      },
      database: transaction,
    });
    return row;
  });
}

/** Retire a sandbox, recording why it will never be resumed. */
export async function markSandboxTerminated({
  sandboxId,
  reason,
  database,
}: MarkSandboxTerminatedInput): Promise<AssessmentSandbox | null> {
  return database.transaction(async (transaction) => {
    const [row] = await transaction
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
    if (!row) return null;

    await recordServerSessionEvent({
      assessmentId: row.assessmentId,
      sandboxId: row.id,
      event: {
        kind: AssessmentSessionEventKind.SandboxTerminated,
        payload: { reason },
      },
      database: transaction,
    });
    return row;
  });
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
