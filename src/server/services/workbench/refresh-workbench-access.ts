import {
  type SandboxPurpose,
  WorkbenchSandboxStatus,
} from "@/lib/enums/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { WorkbenchNotOpenableError } from "@/lib/errors/workbench";
import { toSandboxProviderKind } from "@/lib/helpers/workbench/to-sandbox-provider-kind";
import { toWorkbenchSandboxStatus } from "@/lib/helpers/workbench/to-workbench-sandbox-status";
import type { WorkbenchAccess } from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resolveSandboxProvider } from "@/server/sandbox/resolve-sandbox-provider";
import { findAssessmentForCandidate } from "@/server/services/assessments/helpers";
import {
  findLiveSandbox,
  mintSandboxAccessToken,
} from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RefreshWorkbenchAccessServiceInput = {
  userId: string;
  assessmentId: string;
  purpose: SandboxPurpose;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Deliberately narrower than opening: a socket that lost its token should get
// another one, not provoke a resume the candidate did not ask for.
/** Mint a fresh socket credential for a workbench that is already running. */
export async function refreshWorkbenchAccess({
  userId,
  assessmentId,
  purpose,
  database = db,
}: RefreshWorkbenchAccessServiceInput): Promise<WorkbenchAccess> {
  const assessment = await findAssessmentForCandidate({
    userId,
    assessmentId,
    database,
  });
  if (!assessment) throw new AssessmentNotFoundError();

  const sandbox = await findLiveSandbox({ assessmentId, purpose, database });
  if (
    !sandbox ||
    toWorkbenchSandboxStatus(sandbox.status) !== WorkbenchSandboxStatus.Running ||
    sandbox.daemonUrl === null
  ) {
    throw new WorkbenchNotOpenableError("The workbench is not running");
  }

  const minted = await mintSandboxAccessToken({
    assessmentId,
    sandboxId: sandbox.id,
    userId,
  });

  // Re-minted from the persisted id and daemon URL rather than a live handle, so
  // a resume that changes nothing about the host still hands the socket a template.
  const provider = resolveSandboxProvider(toSandboxProviderKind(sandbox.provider));
  const previewOriginTemplate =
    sandbox.providerSandboxId !== null
      ? provider.buildPortOriginTemplate({
          providerSandboxId: sandbox.providerSandboxId,
          daemonUrl: sandbox.daemonUrl,
        })
      : null;

  return {
    accessToken: minted.token,
    daemonUrl: sandbox.daemonUrl,
    previewOriginTemplate,
    expiresAt: minted.expiresAt,
  };
}
