import type {
  SandboxPurpose,
  SandboxTerminationReason,
} from "@/lib/enums/workbench";
import { SandboxGoneError } from "@/lib/errors/workbench";
import { toSandboxProviderKind } from "@/lib/helpers/workbench/to-sandbox-provider-kind";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resolveSandboxProvider } from "@/server/sandbox/resolve-sandbox-provider";
import {
  findLiveSandbox,
  markSandboxTerminated,
} from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TerminateSandboxInput = {
  assessmentId: string;
  purpose: SandboxPurpose;
  reason: SandboxTerminationReason;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The row is marked terminated whether or not the provider still knows the box:
// a sandbox that is already gone is the outcome this asks for.
/** Kill an assessment's sandbox for good, recording why. */
export async function terminateSandbox({
  assessmentId,
  purpose,
  reason,
  database = db,
}: TerminateSandboxInput): Promise<void> {
  const sandbox = await findLiveSandbox({ assessmentId, purpose, database });
  if (!sandbox) return;

  const providerSandboxId = sandbox.providerSandboxId;
  if (providerSandboxId !== null) {
    const provider = resolveSandboxProvider(
      toSandboxProviderKind(sandbox.provider),
    );
    try {
      await provider.terminate(providerSandboxId);
    } catch (error) {
      if (!(error instanceof SandboxGoneError)) throw error;
    }
  }

  await markSandboxTerminated({ sandboxId: sandbox.id, reason, database });
}
