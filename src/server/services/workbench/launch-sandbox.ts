import { eq } from "drizzle-orm";
import { WORKBENCH_SANDBOX_TIMEOUT_MS } from "@/lib/constants/workbench";
import {
  OpenWorkbenchPlan,
  SandboxProviderKind,
  SandboxPurpose,
  SandboxRuntimeState,
  SandboxTerminationReason,
  WorkbenchSandboxStatus,
} from "@/lib/enums/workbench";
import {
  SandboxGoneError,
  SandboxProvisionError,
} from "@/lib/errors/workbench";
import { resolveOpenWorkbenchPlan } from "@/lib/helpers/workbench/resolve-open-workbench-plan";
import { toSandboxProviderKind } from "@/lib/helpers/workbench/to-sandbox-provider-kind";
import { toWorkbenchSandboxStatus } from "@/lib/helpers/workbench/to-workbench-sandbox-status";
import type { OpenWorkbenchResult, SandboxHandle } from "@/lib/types/workbench";
import type { DbOrTransaction } from "@/server/db/client";
import { assessmentSandbox } from "@/server/db/schema";
import type { AssessmentSandbox } from "@/server/db/types";
import { resolveSandboxProvider } from "@/server/sandbox/resolve-sandbox-provider";
import {
  buildSandboxEnvs,
  findLiveSandbox,
  generateDaemonToken,
  hashDaemonToken,
  markSandboxFailed,
  markSandboxRunning,
  markSandboxTerminated,
  mintSandboxAccessToken,
  touchSandboxActivity,
} from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LaunchSandboxInput = {
  userId: string;
  assessmentId: string;
  /** Locks and checks the assessment inside the claim; throws to refuse the open. */
  authorize: (transaction: DbOrTransaction) => Promise<void>;
  database: DbOrTransaction;
};

type ResumePausedSandboxInput = {
  sandbox: AssessmentSandbox;
  database: DbOrTransaction;
};

type ClaimedSandbox = {
  plan: OpenWorkbenchPlan;
  sandbox: AssessmentSandbox;
};

type ClaimSandboxInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

type SettleSandboxInput = {
  userId: string;
  assessmentId: string;
  sandbox: AssessmentSandbox;
  database: DbOrTransaction;
};

type ToRunningResultInput = {
  userId: string;
  assessmentId: string;
  sandboxId: string;
  daemonUrl: string | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The one place a running workbench is described, so the socket credential
// exists by the time the browser is told the box is up.
async function toRunningResult({
  userId,
  assessmentId,
  sandboxId,
  daemonUrl,
}: ToRunningResultInput): Promise<OpenWorkbenchResult> {
  const minted = await mintSandboxAccessToken({
    assessmentId,
    sandboxId,
    userId,
  });

  return {
    sandboxStatus: WorkbenchSandboxStatus.Running,
    daemonUrl,
    accessToken: minted.token,
    expiresAt: minted.expiresAt,
  };
}

// The sandbox table still has a purpose column; every box is a follow-up now.
async function insertFollowUpSandbox({
  assessmentId,
  database,
}: ClaimSandboxInput): Promise<AssessmentSandbox> {
  const [created] = await database
    .insert(assessmentSandbox)
    .values({
      assessmentId,
      purpose: SandboxPurpose.FollowUp,
      provider: SandboxProviderKind.E2b,
    })
    .returning();
  if (!created) throw new SandboxProvisionError();
  return created;
}

// Every provider call is outside the transaction: creating a box takes tens of
// seconds and the assessment lock must not be held across it.
async function startSandbox({
  userId,
  assessmentId,
  sandbox,
  database,
}: SettleSandboxInput): Promise<OpenWorkbenchResult> {
  const provider = resolveSandboxProvider(
    toSandboxProviderKind(sandbox.provider),
  );
  const daemonToken = generateDaemonToken();

  try {
    // The daemon calls /bootstrap the instant it boots, inside provider.create,
    // so its token hash has to be on the row before the box exists rather than
    // deferred to markSandboxRunning, which only runs once create returns.
    await database
      .update(assessmentSandbox)
      .set({ daemonTokenHash: hashDaemonToken(daemonToken) })
      .where(eq(assessmentSandbox.id, sandbox.id));

    console.log(
      `[workbench] startSandbox: stamped daemon_token_hash on row ${sandbox.id}, creating follow-up box for assessment ${assessmentId}`,
    );
    const handle = await provider.create({
      assessmentId,
      sandboxId: sandbox.id,
      envs: buildSandboxEnvs({
        assessmentId,
        sandboxId: sandbox.id,
        daemonToken,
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
      database,
    });

    return toRunningResult({
      userId,
      assessmentId,
      sandboxId: sandbox.id,
      daemonUrl: handle.daemonUrl,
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
}: SettleSandboxInput): Promise<OpenWorkbenchResult> {
  const handle = await resumePausedSandbox({ sandbox, database });

  return toRunningResult({
    userId,
    assessmentId,
    sandboxId: sandbox.id,
    daemonUrl: handle.daemonUrl,
  });
}

// A sandbox the provider has forgotten leaves a live row nothing can resume, so
// it is retired here and the caller starts a fresh one.
async function replaceGoneSandbox({
  userId,
  assessmentId,
  sandbox,
  database,
}: SettleSandboxInput): Promise<OpenWorkbenchResult> {
  await markSandboxTerminated({
    sandboxId: sandbox.id,
    reason: SandboxTerminationReason.ProviderGone,
    database,
  });

  const created = await insertFollowUpSandbox({ assessmentId, database });

  return startSandbox({ userId, assessmentId, sandbox: created, database });
}

// Runs under the caller's assessment lock, so two tabs racing to open the
// follow-up see one live row and the second is told `creating`.
async function claimSandbox({
  assessmentId,
  database,
}: ClaimSandboxInput): Promise<ClaimedSandbox> {
  const liveSandbox = await findLiveSandbox({ assessmentId, database });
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
      database,
    });
  }

  if (
    plan === OpenWorkbenchPlan.Create ||
    plan === OpenWorkbenchPlan.RecreateStale
  ) {
    const created = await insertFollowUpSandbox({ assessmentId, database });
    return { plan: OpenWorkbenchPlan.Create, sandbox: created };
  }

  if (!liveSandbox) throw new SandboxProvisionError();
  return { plan, sandbox: liveSandbox };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The daemon token is only ever injected, so a resumed box keeps the one it was
// started with and the stored hash still matches.
/** Wake a paused sandbox and mark its row running again, returning the live handle. */
export async function resumePausedSandbox({
  sandbox,
  database,
}: ResumePausedSandboxInput): Promise<SandboxHandle> {
  const provider = resolveSandboxProvider(
    toSandboxProviderKind(sandbox.provider),
  );
  const providerSandboxId = sandbox.providerSandboxId;
  if (providerSandboxId === null) {
    throw new SandboxProvisionError("The workbench has no sandbox to resume");
  }

  const handle = await provider.resume(providerSandboxId);

  // Expected as claimed: `paused`, or `running` when the provider paused the
  // box on its own and the row never learned.
  await markSandboxRunning({
    sandboxId: sandbox.id,
    providerSandboxId: handle.providerSandboxId,
    daemonUrl: handle.daemonUrl,
    daemonTokenHash: sandbox.daemonTokenHash ?? "",
    expectedStatus: toWorkbenchSandboxStatus(sandbox.status),
    database,
  });

  return handle;
}

// Two phases on purpose: a short transaction claims the one live sandbox row
// under the assessment lock, then the slow provider work happens outside it.
// A second tab that arrives mid-create is told `creating` and polls.
/** Bring an assessment's follow-up sandbox up, creating, resuming, or reporting it. */
export async function launchSandbox({
  userId,
  assessmentId,
  authorize,
  database,
}: LaunchSandboxInput): Promise<OpenWorkbenchResult> {
  const { plan, sandbox } = await database.transaction(async (transaction) => {
    await authorize(transaction);
    return claimSandbox({ assessmentId, database: transaction });
  });

  const settle: SettleSandboxInput = {
    userId,
    assessmentId,
    sandbox,
    database,
  };

  switch (plan) {
    case OpenWorkbenchPlan.Create:
    case OpenWorkbenchPlan.RecreateStale:
      return startSandbox(settle);

    case OpenWorkbenchPlan.Report:
      return {
        sandboxStatus: WorkbenchSandboxStatus.Creating,
        daemonUrl: null,
        accessToken: null,
        expiresAt: null,
      };

    case OpenWorkbenchPlan.Resume:
      try {
        return await resumeSandbox(settle);
      } catch (error) {
        if (!(error instanceof SandboxGoneError)) throw error;
        return replaceGoneSandbox(settle);
      }

    case OpenWorkbenchPlan.Verify: {
      const provider = resolveSandboxProvider(
        toSandboxProviderKind(sandbox.provider),
      );
      const providerSandboxId = sandbox.providerSandboxId;
      if (providerSandboxId === null) return replaceGoneSandbox(settle);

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
            daemonUrl: sandbox.daemonUrl,
          });
        case SandboxRuntimeState.Paused:
          return resumeSandbox(settle);
        case SandboxRuntimeState.Gone:
          return replaceGoneSandbox(settle);
      }
    }
  }
}
