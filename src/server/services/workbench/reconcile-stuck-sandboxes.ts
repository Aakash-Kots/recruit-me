import { and, eq, inArray, lt } from "drizzle-orm";
import { WORKBENCH_SANDBOX_CREATE_TIMEOUT_MS } from "@/lib/constants/workbench";
import {
  SandboxRuntimeState,
  SandboxTerminationReason,
  WorkbenchSandboxStatus,
} from "@/lib/enums/workbench";
import { toSandboxProviderKind } from "@/lib/helpers/workbench/to-sandbox-provider-kind";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentSandbox } from "@/server/db/schema";
import { resolveSandboxProvider } from "@/server/sandbox/resolve-sandbox-provider";
import {
  markSandboxFailed,
  markSandboxTerminated,
} from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReconcileStuckSandboxesInput = {
  now: Date;
  database?: DbOrTransaction;
};

type ReconcileStuckSandboxesResult = {
  failedCount: number;
  reconciledCount: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CREATE_TIMEOUT_FAILURE_REASON = "Sandbox never finished provisioning.";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Two ways a sandbox strands: it never leaves `creating`, or the provider reaped
// it while the row still reads live. Either way the live row blocks the next
// open, which the one-live-sandbox index allows only once the row is retired.
/** Fail sandboxes stuck provisioning and retire ones the provider has already dropped. */
export async function reconcileStuckSandboxes({
  now,
  database = db,
}: ReconcileStuckSandboxesInput): Promise<ReconcileStuckSandboxesResult> {
  const createdBefore = new Date(
    now.getTime() - WORKBENCH_SANDBOX_CREATE_TIMEOUT_MS,
  );

  const stuckRows = await database
    .select({ id: assessmentSandbox.id })
    .from(assessmentSandbox)
    .where(
      and(
        eq(assessmentSandbox.status, WorkbenchSandboxStatus.Creating),
        lt(assessmentSandbox.createdAt, createdBefore),
      ),
    );

  let failedCount = 0;
  for (const row of stuckRows) {
    try {
      const failed = await markSandboxFailed({
        sandboxId: row.id,
        failureReason: CREATE_TIMEOUT_FAILURE_REASON,
        database,
      });
      if (failed) failedCount += 1;
    } catch {
      // Left creating for the next tick rather than failing the whole sweep.
    }
  }

  // Only running and paused rows carry a provider id to probe; a creating row
  // that has one is still within its timeout and is left for the sweep above.
  const liveRows = await database
    .select({
      id: assessmentSandbox.id,
      provider: assessmentSandbox.provider,
      providerSandboxId: assessmentSandbox.providerSandboxId,
    })
    .from(assessmentSandbox)
    .where(
      inArray(assessmentSandbox.status, [
        WorkbenchSandboxStatus.Running,
        WorkbenchSandboxStatus.Paused,
      ]),
    );

  let reconciledCount = 0;
  for (const row of liveRows) {
    if (row.providerSandboxId === null) continue;
    try {
      const provider = resolveSandboxProvider(
        toSandboxProviderKind(row.provider),
      );
      const runtimeState = await provider.readRuntimeState(
        row.providerSandboxId,
      );
      if (runtimeState !== SandboxRuntimeState.Gone) continue;

      const terminated = await markSandboxTerminated({
        sandboxId: row.id,
        reason: SandboxTerminationReason.ProviderGone,
        database,
      });
      if (terminated) reconciledCount += 1;
    } catch {
      // Left live for the next tick rather than failing the whole sweep.
    }
  }

  return { failedCount, reconciledCount };
}
