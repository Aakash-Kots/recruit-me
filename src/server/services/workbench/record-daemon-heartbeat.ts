import { eq } from "drizzle-orm";
import type { DaemonHeartbeat } from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentSandbox } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordDaemonHeartbeatInput = {
  sandboxId: string;
  heartbeat: DaemonHeartbeat;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A beat only counts as activity when somebody is attached or a turn is
// running; otherwise the daemon would keep its own box alive forever.
/** Record what a daemon reports about itself, advancing the idle clock if it is busy. */
export async function recordDaemonHeartbeat({
  sandboxId,
  heartbeat,
  database = db,
}: RecordDaemonHeartbeatInput): Promise<void> {
  const isBusy = heartbeat.connectedClients > 0 || heartbeat.runningTurns > 0;

  await database
    .update(assessmentSandbox)
    .set({
      daemonVersion: heartbeat.daemonVersion,
      ...(isBusy ? { lastActiveAt: new Date() } : {}),
    })
    .where(eq(assessmentSandbox.id, sandboxId));
}
