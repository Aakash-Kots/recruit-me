import { eq } from "drizzle-orm";
import { DAEMON_AUTHENTICATED_SANDBOX_STATUSES } from "@/lib/constants/workbench";
import { SandboxNotAuthenticatedError } from "@/lib/errors/workbench";
import { toSandboxPurpose } from "@/lib/helpers/workbench/to-sandbox-purpose";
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
  const tokenHash = hashDaemonToken(daemonToken);
  const hashPrefix = tokenHash.slice(0, 12);

  const [row] = await database
    .select()
    .from(assessmentSandbox)
    .where(eq(assessmentSandbox.daemonTokenHash, tokenHash))
    .limit(1);

  if (!row) {
    console.error(
      `[workbench] daemon auth REJECTED: no sandbox row has daemon_token_hash ${hashPrefix}… — the row's hash is still null (daemon called /bootstrap before markSandboxRunning wrote it) or the token is stale`,
    );
    throw new SandboxNotAuthenticatedError();
  }

  const status = toWorkbenchSandboxStatus(row.status);
  if (!DAEMON_AUTHENTICATED_SANDBOX_STATUSES.includes(status)) {
    console.error(
      `[workbench] daemon auth REJECTED: sandbox ${row.id} matched token ${hashPrefix}… but status is "${status}" (needs creating|running) — the box outlived its row`,
    );
    throw new SandboxNotAuthenticatedError();
  }

  console.log(
    `[workbench] daemon authenticated: sandbox ${row.id} (assessment ${row.assessmentId}) status "${status}"`,
  );

  return {
    sandboxId: row.id,
    assessmentId: row.assessmentId,
    providerSandboxId: row.providerSandboxId,
    status,
    purpose: toSandboxPurpose(row.purpose),
  };
}
