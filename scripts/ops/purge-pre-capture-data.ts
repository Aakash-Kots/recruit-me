// Deletes the pre-capture rows the PR 6 migration would trip on: live work
// sandboxes, live annotation rows, AI-collaboration runs and workbench attempts.
// Run it before `db:migrate`. Every step is guarded by the old schema's tables,
// columns or enum values, so a second run, or a run after the migration, is a no-op.
import { type SQL, sql } from "drizzle-orm";
import { SandboxProviderKind } from "@/lib/enums/workbench";
import { SandboxGoneError } from "@/lib/errors/workbench";
import { db } from "@/server/db/client";
import { resolveSandboxProvider } from "@/server/sandbox/resolve-sandbox-provider";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkSandboxRow = {
  id: string;
  provider_sandbox_id: string;
};

type ExistsRow = {
  exists: boolean;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether the old schema's table is still there. */
async function hasTable(table: string): Promise<boolean> {
  const result = await db.execute<ExistsRow>(
    sql`select to_regclass(${table}) is not null as exists`,
  );
  return result.rows[0]?.exists === true;
}

/** Whether the old schema's column is still there. */
async function hasColumn(table: string, column: string): Promise<boolean> {
  const result = await db.execute<ExistsRow>(sql`
    select exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = ${table} and column_name = ${column}
    ) as exists
  `);
  return result.rows[0]?.exists === true;
}

/** Runs one write and returns how many rows it touched. */
async function countAffected(statement: SQL): Promise<number> {
  const result = await db.execute(statement);
  return result.rowCount ?? 0;
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

let killedSandboxCount = 0;
let deletedSandboxCount = 0;
if (await hasColumn("assessment_sandbox", "purpose")) {
  const liveWorkSandboxes = await db.execute<WorkSandboxRow>(sql`
    select id, provider_sandbox_id from assessment_sandbox
    where purpose::text = 'work'
      and status::text in ('creating', 'running', 'paused')
      and provider_sandbox_id is not null
  `);
  const provider = resolveSandboxProvider(SandboxProviderKind.E2b);
  for (const row of liveWorkSandboxes.rows) {
    try {
      await provider.terminate(row.provider_sandbox_id);
    } catch (error) {
      if (!(error instanceof SandboxGoneError)) throw error;
    }
    killedSandboxCount += 1;
  }
  deletedSandboxCount = await countAffected(
    sql`delete from assessment_sandbox where purpose::text = 'work'`,
  );
}

const deletedAnnotationCount = await countAffected(
  sql`delete from capture_annotation where session_record_id is null`,
);

// Once the digest table is gone, an AI-collaboration run is a new settled one, not a stale citer.
const deletedAiCollaborationRunCount = (await hasTable(
  "assessment_ai_collaboration_digest",
))
  ? await countAffected(
      sql`delete from assessment_eval_run where eval::text = 'ai_collaboration'`,
    )
  : 0;

const deletedAssessmentCount = await countAffected(
  sql`delete from assessment where environment::text = 'workbench'`,
);

const switchedRoleAssessmentCount = await countAffected(sql`
  update role_assessment set environment = 'own_harness'
  where environment::text = 'workbench'
`);

const clearedTerminationReasonCount = await countAffected(sql`
  update assessment_sandbox set termination_reason = null
  where termination_reason::text in ('assessment_frozen', 'assessment_closed')
`);

console.log(`Killed ${killedSandboxCount} live work sandboxes.`);
console.log(`Deleted ${deletedSandboxCount} work sandbox rows.`);
console.log(`Deleted ${deletedAnnotationCount} live annotation rows.`);
console.log(
  `Deleted ${deletedAiCollaborationRunCount} AI-collaboration eval runs.`,
);
console.log(`Deleted ${deletedAssessmentCount} workbench assessments.`);
console.log(
  `Switched ${switchedRoleAssessmentCount} workbench role assessments to own harness.`,
);
console.log(
  `Cleared ${clearedTerminationReasonCount} work-only termination reasons.`,
);

process.exit(0);

export {};
