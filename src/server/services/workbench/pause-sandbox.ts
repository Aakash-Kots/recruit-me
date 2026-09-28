import {
  type SandboxPurpose,
  SandboxTerminationReason,
  WorkbenchSandboxStatus,
} from "@/lib/enums/workbench";
import { SandboxGoneError } from "@/lib/errors/workbench";
import { toSandboxProviderKind } from "@/lib/helpers/workbench/to-sandbox-provider-kind";
import { toWorkbenchSandboxStatus } from "@/lib/helpers/workbench/to-workbench-sandbox-status";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resolveSandboxProvider } from "@/server/sandbox/resolve-sandbox-provider";
import {
  findLiveSandbox,
  markSandboxPaused,
  markSandboxTerminated,
  requestDaemonPreparePause,
} from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PauseSandboxInput = {
  assessmentId: string;
  purpose: SandboxPurpose;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Idempotent: an assessment with no running sandbox is already in the state the
// caller wanted, and a box the provider has forgotten is retired instead.
/** Pause an assessment's running sandbox, freeing its compute until it is reopened. */
export async function pauseSandbox({
  assessmentId,
  purpose,
  database = db,
}: PauseSandboxInput): Promise<void> {
  const sandbox = await findLiveSandbox({ assessmentId, purpose, database });
  if (!sandbox) return;
  if (
    toWorkbenchSandboxStatus(sandbox.status) !== WorkbenchSandboxStatus.Running
  ) {
    return;
  }

  const providerSandboxId = sandbox.providerSandboxId;
  if (providerSandboxId === null) return;

  const provider = resolveSandboxProvider(
    toSandboxProviderKind(sandbox.provider),
  );

  // The last chance to get the candidate's commits off the box: pushed here they
  // survive the snapshot, so a pause never silently strands committed work.
  await requestDaemonPreparePause({ sandbox });

  try {
    await provider.pause(providerSandboxId);
  } catch (error) {
    if (!(error instanceof SandboxGoneError)) throw error;

    await markSandboxTerminated({
      sandboxId: sandbox.id,
      reason: SandboxTerminationReason.ProviderGone,
      database,
    });
    return;
  }

  await markSandboxPaused({
    sandboxId: sandbox.id,
    expectedStatus: WorkbenchSandboxStatus.Running,
    database,
  });
}
