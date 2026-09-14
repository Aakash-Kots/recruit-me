import { eq } from "drizzle-orm";
import { WORKBENCH_SANDBOX_TIMEOUT_MS } from "@/lib/constants/workbench";
import {
  AssessmentEnvironment,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  AssessmentSessionEventKind,
  OpenWorkbenchPlan,
  SandboxProviderKind,
  SandboxRuntimeState,
  SandboxTerminationReason,
  WorkbenchSandboxStatus,
} from "@/lib/enums/workbench";
import {
  SandboxGoneError,
  SandboxProvisionError,
  WorkbenchNotOpenableError,
} from "@/lib/errors/workbench";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { resolveOpenWorkbenchPlan } from "@/lib/helpers/workbench/resolve-open-workbench-plan";
import { toSandboxProviderKind } from "@/lib/helpers/workbench/to-sandbox-provider-kind";
import { toWorkbenchSandboxStatus } from "@/lib/helpers/workbench/to-workbench-sandbox-status";
import type { OpenWorkbenchResult } from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentSandbox } from "@/server/db/schema";
import type { AssessmentSandbox } from "@/server/db/types";
import type { SandboxProvider } from "@/server/sandbox/sandbox-provider";
import { resolveSandboxProvider } from "@/server/sandbox/resolve-sandbox-provider";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { lockAssessmentForCandidate } from "@/server/services/assessments/helpers";
import { ensureDefaultWorktree } from "@/server/services/workbench/ensure-default-worktree";
import { findActiveAgentCredentialToken } from "@/server/services/workbench/find-agent-credential";
import { interruptOrphanedAgentSessions } from "@/server/services/workbench/interrupt-orphaned-agent-sessions";
import {
  buildSandboxEnvs,
  findLiveSandbox,
  generateDaemonToken,
  hashDaemonToken,
  markSandboxFailed,
  markSandboxRunning,
  markSandboxTerminated,
  mintSandboxAccessToken,
  resolveCandidateProfileForSandbox,
  touchSandboxActivity,
} from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OpenWorkbenchServiceInput = {
  userId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

type ClaimedSandbox = {
  plan: OpenWorkbenchPlan;
  sandbox: AssessmentSandbox;
};

type StartSandboxInput = {
  userId: string;
  assessmentId: string;
  sandbox: AssessmentSandbox;
  database: DbOrTransaction;
};

type LaunchSandboxInput = StartSandboxInput & {
  /** The row this one replaces because the provider forgot it; null for a first create. */
  replacedSandboxId: string | null;
};

type ToRunningResultInput = {
  userId: string;
  assessmentId: string;
  sandboxId: string;
  provider: SandboxProvider;
  providerSandboxId: string | null;
  daemonUrl: string | null;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The one place a running workbench is described, so the worktree row and the
// socket credential exist by the time the browser is told the box is up.
async function toRunningResult({
  userId,
  assessmentId,
  sandboxId,
  provider,
  providerSandboxId,
  daemonUrl,
  database,
}: ToRunningResultInput): Promise<OpenWorkbenchResult> {
  await ensureDefaultWorktree({ assessmentId, database });
  const minted = await mintSandboxAccessToken({
    assessmentId,
    sandboxId,
    userId,
  });

  // Minted from the id and daemon URL, never a live handle: reading a host must
  // not resume a paused box. Null when either is missing or the host drifts.
  const previewOriginTemplate =
    providerSandboxId !== null && daemonUrl !== null
      ? provider.buildPortOriginTemplate({ providerSandboxId, daemonUrl })
      : null;

  return {
    sandboxStatus: WorkbenchSandboxStatus.Running,
    daemonUrl,
    previewOriginTemplate,
    accessToken: minted.token,
    expiresAt: minted.expiresAt,
  };
}

// Every provider call is outside the transaction: creating a box takes tens of
// seconds and the assessment lock must not be held across it.
async function startSandbox({
  userId,
  assessmentId,
  sandbox,
  replacedSandboxId,
  database,
}: LaunchSandboxInput): Promise<OpenWorkbenchResult> {
  const providerKind = toSandboxProviderKind(sandbox.provider);
  const provider = resolveSandboxProvider(providerKind);
  const daemonToken = generateDaemonToken();

  // Injected only into this candidate's own box and only into the daemon
  // process env; a missing credential opens normally and the panel gates 06.
  const candidateProfileId = await resolveCandidateProfileForSandbox({
    assessmentId,
    database,
  });
  const agentToken =
    (await findActiveAgentCredentialToken({ candidateProfileId, database })) ??
    undefined;

  try {
    // The daemon calls /bootstrap the instant it boots, inside provider.create,
    // so its token hash has to be on the row before the box exists rather than
    // deferred to markSandboxRunning, which only runs once create returns.
    await database
      .update(assessmentSandbox)
      .set({ daemonTokenHash: hashDaemonToken(daemonToken) })
      .where(eq(assessmentSandbox.id, sandbox.id));

    console.log(
      `[workbench] startSandbox: stamped daemon_token_hash on row ${sandbox.id}, creating box for assessment ${assessmentId}`,
    );
    const handle = await provider.create({
      assessmentId,
      sandboxId: sandbox.id,
      envs: buildSandboxEnvs({
        assessmentId,
        sandboxId: sandbox.id,
        daemonToken,
        agentToken,
      }),
      timeoutMs: WORKBENCH_SANDBOX_TIMEOUT_MS,
    });

    console.log(
      `[workbench] startSandbox: box ${handle.providerSandboxId} healthy, daemon at ${handle.daemonUrl}; writing hash + marking running now`,
    );
    await markSandboxRunning({
      sandboxId: sandbox.id,
      providerSandboxId: handle.providerSandboxId,
      daemonUrl: handle.daemonUrl,
      daemonTokenHash: hashDaemonToken(daemonToken),
      expectedStatus: WorkbenchSandboxStatus.Creating,
      event: {
        kind: AssessmentSessionEventKind.SandboxCreated,
        payload: { provider: providerKind, replacedSandboxId },
      },
      database,
    });

    return toRunningResult({
      userId,
      assessmentId,
      sandboxId: sandbox.id,
      provider,
      providerSandboxId: handle.providerSandboxId,
      daemonUrl: handle.daemonUrl,
      database,
    });
  } catch (error) {
    console.error(
      `[workbench] startSandbox FAILED for sandbox ${sandbox.id}:`,
      error instanceof Error ? error.message : error,
    );
    // The row is retired rather than left `creating`, so the partial unique
    // index does not block the candidate's next attempt.
    await markSandboxFailed({
      sandboxId: sandbox.id,
      failureReason: error instanceof Error ? error.message : String(error),
      database,
    });
    throw error;
  }
}

async function resumeSandbox({
  userId,
  assessmentId,
  sandbox,
  database,
}: StartSandboxInput): Promise<OpenWorkbenchResult> {
  const provider = resolveSandboxProvider(toSandboxProviderKind(sandbox.provider));
  const providerSandboxId = sandbox.providerSandboxId;
  if (providerSandboxId === null) {
    throw new SandboxProvisionError("The workbench has no sandbox to resume");
  }

  // The daemon token is only ever injected, so a resumed box keeps the one it
  // was started with and the stored hash still matches.
  const handle = await provider.resume(providerSandboxId);

  // Expected as claimed: `paused`, or `running` when the provider paused the
  // box on its own and the row never learned, so there is no pause to measure.
  await markSandboxRunning({
    sandboxId: sandbox.id,
    providerSandboxId: handle.providerSandboxId,
    daemonUrl: handle.daemonUrl,
    daemonTokenHash: sandbox.daemonTokenHash ?? "",
    expectedStatus: toWorkbenchSandboxStatus(sandbox.status),
    event: {
      kind: AssessmentSessionEventKind.SandboxResumed,
      payload: {
        pausedMs: sandbox.pausedAt
          ? Math.max(0, Date.now() - sandbox.pausedAt.getTime())
          : null,
      },
    },
    database,
  });

  return toRunningResult({
    userId,
    assessmentId,
    sandboxId: sandbox.id,
    provider,
    providerSandboxId: handle.providerSandboxId,
    daemonUrl: handle.daemonUrl,
    database,
  });
}

// A sandbox the provider has forgotten leaves a live row nothing can resume, so
// it is retired here and the caller starts a fresh one.
async function replaceGoneSandbox({
  userId,
  assessmentId,
  sandbox,
  database,
}: StartSandboxInput): Promise<OpenWorkbenchResult> {
  await markSandboxTerminated({
    sandboxId: sandbox.id,
    reason: SandboxTerminationReason.ProviderGone,
    database,
  });
  // The replacement daemon will bootstrap the instant it boots, so any turn the
  // gone sandbox left open is interrupted before the new one is started.
  await interruptOrphanedAgentSessions({ assessmentId, database });

  const [created] = await database
    .insert(assessmentSandbox)
    .values({ assessmentId, provider: SandboxProviderKind.E2b })
    .returning();
  if (!created) throw new SandboxProvisionError();

  return startSandbox({
    userId,
    assessmentId,
    sandbox: created,
    replacedSandboxId: sandbox.id,
    database,
  });
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Two phases on purpose: a short transaction claims the one live sandbox row
// under the assessment lock, then the slow provider work happens outside it. A
// second tab that arrives mid-create is told `creating` and polls.
/** Bring a candidate's workbench up, creating, resuming, or reporting the sandbox. */
export async function openWorkbench({
  userId,
  assessmentId,
  database = db,
}: OpenWorkbenchServiceInput): Promise<OpenWorkbenchResult> {
  const claimed = await database.transaction(
    async (transaction): Promise<ClaimedSandbox> => {
      const locked = await lockAssessmentForCandidate({
        userId,
        assessmentId,
        database: transaction,
      });
      if (!locked) throw new AssessmentNotFoundError();

      if (toAssessmentEnvironment(locked.environment) !== AssessmentEnvironment.Workbench) {
        throw new WorkbenchNotOpenableError(
          "This assessment is worked on locally, not in a workbench",
        );
      }
      if (toAssessmentStatus(locked.status) !== AssessmentStatus.InProgress) {
        throw new WorkbenchNotOpenableError(
          "The workbench is only open while the assessment is in progress",
        );
      }

      const liveSandbox = await findLiveSandbox({
        assessmentId,
        database: transaction,
      });
      const plan = resolveOpenWorkbenchPlan({
        liveSandbox: liveSandbox
          ? {
              status: toWorkbenchSandboxStatus(liveSandbox.status),
              providerSandboxId: liveSandbox.providerSandboxId,
              createdAt: liveSandbox.createdAt,
            }
          : null,
        now: new Date(),
      });

      if (plan === OpenWorkbenchPlan.RecreateStale && liveSandbox) {
        await markSandboxFailed({
          sandboxId: liveSandbox.id,
          failureReason: "The sandbox never finished being created",
          database: transaction,
        });
        // The fresh sandbox's daemon calls /bootstrap the instant it boots, so
        // the interrupt note must be counted here, before provider.create().
        await interruptOrphanedAgentSessions({
          assessmentId,
          database: transaction,
        });
      }

      if (
        plan === OpenWorkbenchPlan.Create ||
        plan === OpenWorkbenchPlan.RecreateStale
      ) {
        const [created] = await transaction
          .insert(assessmentSandbox)
          .values({ assessmentId, provider: SandboxProviderKind.E2b })
          .returning();
        if (!created) throw new SandboxProvisionError();

        return { plan: OpenWorkbenchPlan.Create, sandbox: created };
      }

      if (!liveSandbox) throw new SandboxProvisionError();
      return { plan, sandbox: liveSandbox };
    },
  );

  const { plan, sandbox } = claimed;

  switch (plan) {
    case OpenWorkbenchPlan.Create:
    case OpenWorkbenchPlan.RecreateStale:
      return startSandbox({
        userId,
        assessmentId,
        sandbox,
        replacedSandboxId: null,
        database,
      });

    case OpenWorkbenchPlan.Report:
      return {
        sandboxStatus: WorkbenchSandboxStatus.Creating,
        daemonUrl: null,
        previewOriginTemplate: null,
        accessToken: null,
        expiresAt: null,
      };

    case OpenWorkbenchPlan.Resume:
      try {
        return await resumeSandbox({ userId, assessmentId, sandbox, database });
      } catch (error) {
        if (!(error instanceof SandboxGoneError)) throw error;
        return replaceGoneSandbox({ userId, assessmentId, sandbox, database });
      }

    case OpenWorkbenchPlan.Verify: {
      const provider = resolveSandboxProvider(
        toSandboxProviderKind(sandbox.provider),
      );
      const providerSandboxId = sandbox.providerSandboxId;
      if (providerSandboxId === null) {
        return replaceGoneSandbox({ userId, assessmentId, sandbox, database });
      }

      const runtimeState = await provider.readRuntimeState(providerSandboxId);
      switch (runtimeState) {
        case SandboxRuntimeState.Running:
          // Reopening is activity, and it pushes the provider's own auto-pause
          // clock out by another full window.
          await provider.refreshTimeout({
            providerSandboxId,
            timeoutMs: WORKBENCH_SANDBOX_TIMEOUT_MS,
          });
          await touchSandboxActivity({ sandboxId: sandbox.id, database });
          return toRunningResult({
            userId,
            assessmentId,
            sandboxId: sandbox.id,
            provider,
            providerSandboxId,
            daemonUrl: sandbox.daemonUrl,
            database,
          });
        case SandboxRuntimeState.Paused:
          return resumeSandbox({ userId, assessmentId, sandbox, database });
        case SandboxRuntimeState.Gone:
          return replaceGoneSandbox({ userId, assessmentId, sandbox, database });
      }
    }
  }
}
