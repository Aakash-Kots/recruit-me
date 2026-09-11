import { and, eq, inArray } from "drizzle-orm";
import { DAEMON_AUTHENTICATED_SANDBOX_STATUSES } from "@/lib/constants/workbench";
import { SandboxNotAuthenticatedError } from "@/lib/errors/workbench";
import { toWorkbenchSandboxStatus } from "@/lib/helpers/workbench/to-workbench-sandbox-status";
import type { AuthenticatedSandbox } from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentSandbox } from "@/server/db/schema";
import { hashDaemonToken } from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthenticateSandboxInput = {
  daemonToken: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The status is part of the lookup, not a check after it: a paused or retired
// box has no daemon, so a token that still hashes to its row has outlived what
// it authenticated.
/** Resolve the plaintext token a daemon presents to the sandbox row it belongs to. */
export async function authenticateSandbox({
  daemonToken,
  database = db,
}: AuthenticateSandboxInput): Promise<AuthenticatedSandbox> {
  const [row] = await database
    .select()
    .from(assessmentSandbox)
    .where(
      and(
        eq(assessmentSandbox.daemonTokenHash, hashDaemonToken(daemonToken)),
        inArray(assessmentSandbox.status, [
          ...DAEMON_AUTHENTICATED_SANDBOX_STATUSES,
        ]),
      ),
    )
    .limit(1);

  if (!row) throw new SandboxNotAuthenticatedError();

  return {
    sandboxId: row.id,
    assessmentId: row.assessmentId,
    providerSandboxId: row.providerSandboxId,
    status: toWorkbenchSandboxStatus(row.status),
  };
}
