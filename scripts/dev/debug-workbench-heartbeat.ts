import { desc, eq } from "drizzle-orm";
import { parseArgs } from "node:util";
import { WORKBENCH_IDLE_PAUSE_MS } from "@/lib/constants/workbench";
import { WorkbenchSandboxStatus } from "@/lib/enums/workbench";
import { db } from "@/server/db/client";
import { assessmentSandbox } from "@/server/db/schema";

// Watches what the daemon's heartbeat writes: `daemon_version` once, and
// `last_active_at` only while a browser is attached.

const { values } = parseArgs({
  options: { seconds: { type: "string" }, every: { type: "string" } },
  strict: true,
});

const totalMs = Number(values.seconds ?? "180") * 1000;
const intervalMs = Number(values.every ?? "15") * 1000;

const [row] = await db
  .select()
  .from(assessmentSandbox)
  .where(eq(assessmentSandbox.status, WorkbenchSandboxStatus.Running))
  .orderBy(desc(assessmentSandbox.createdAt))
  .limit(1);

if (row === undefined) {
  console.error("No running sandbox.");
  process.exit(1);
}

console.log(`sandbox: ${row.id}`);
console.log(`heartbeat interval: 60s | idle pause threshold: ${WORKBENCH_IDLE_PAUSE_MS / 60000}m\n`);

let previousActiveAt: number | null = null;
const startedAt = Date.now();

while (Date.now() - startedAt < totalMs) {
  const [current] = await db
    .select({
      lastActiveAt: assessmentSandbox.lastActiveAt,
      daemonVersion: assessmentSandbox.daemonVersion,
      status: assessmentSandbox.status,
    })
    .from(assessmentSandbox)
    .where(eq(assessmentSandbox.id, row.id))
    .limit(1);

  if (current === undefined) {
    console.log("row vanished");
    break;
  }

  const activeAt = current.lastActiveAt?.getTime() ?? null;
  const moved =
    previousActiveAt !== null && activeAt !== null && activeAt > previousActiveAt;
  const elapsed = Math.round((Date.now() - startedAt) / 1000);

  console.log(
    [
      `t+${String(elapsed).padStart(3)}s`,
      `status=${current.status}`,
      `version=${current.daemonVersion ?? "NULL"}`,
      `last_active_at=${current.lastActiveAt?.toISOString() ?? "NULL"}`,
      moved ? "ADVANCED" : previousActiveAt === null ? "" : "unchanged",
    ].join("  "),
  );

  previousActiveAt = activeAt;
  await Bun.sleep(intervalMs);
}
