// Puts on each role every brief its leads were already assessed with, so issuing
// again keeps working once a brief must be on the role. Briefs are placed after any
// the role already has, in the order they were first sent. Pass --dry-run to print.
import { asc, eq, min } from "drizzle-orm";
import { parseArgs } from "node:util";
import { db } from "@/server/db/client";
import { assessment, assessmentBrief, lead, role, roleBrief } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IssuedPair = {
  organizationId: string;
  roleId: string;
  roleName: string;
  briefId: string;
  briefTitle: string;
  firstIssuedAt: Date | null;
};

type PlannedRoleBrief = IssuedPair & {
  position: number;
};

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const { values } = parseArgs({
  options: { "dry-run": { type: "boolean" } },
  strict: true,
});
const isDryRun = values["dry-run"] === true;

const firstIssuedAt = min(assessment.invitedAt);
const [issuedPairs, existingRows] = await Promise.all([
  db
    .select({
      organizationId: lead.organizationId,
      roleId: lead.roleId,
      roleName: role.name,
      briefId: assessment.briefId,
      briefTitle: assessmentBrief.title,
      firstIssuedAt,
    })
    .from(assessment)
    .innerJoin(lead, eq(lead.id, assessment.leadId))
    .innerJoin(role, eq(role.id, lead.roleId))
    .innerJoin(assessmentBrief, eq(assessmentBrief.id, assessment.briefId))
    .groupBy(
      lead.organizationId,
      lead.roleId,
      role.name,
      assessment.briefId,
      assessmentBrief.title,
    )
    .orderBy(asc(lead.roleId), asc(firstIssuedAt)),
  db
    .select({
      roleId: roleBrief.roleId,
      briefId: roleBrief.briefId,
      position: roleBrief.position,
    })
    .from(roleBrief),
]);

const attachedKeys = new Set(
  existingRows.map((row) => `${row.roleId}:${row.briefId}`),
);
const nextPositionByRole = existingRows.reduce(
  (positions, row) =>
    positions.set(
      row.roleId,
      Math.max(positions.get(row.roleId) ?? 0, row.position + 1),
    ),
  new Map<string, number>(),
);

// Pairs arrive grouped by role in first-issue order, so each role's missing
// briefs take the next free positions in turn.
const planned = issuedPairs
  .filter((pair: IssuedPair) => !attachedKeys.has(`${pair.roleId}:${pair.briefId}`))
  .reduce<PlannedRoleBrief[]>((rows, pair) => {
    const takenInRun = rows.filter((row) => row.roleId === pair.roleId).length;
    const position = (nextPositionByRole.get(pair.roleId) ?? 0) + takenInRun;
    return [...rows, { ...pair, position }];
  }, []);

if (planned.length === 0) {
  console.log("Every brief sent on a role is already on it.");
  process.exit(0);
}

for (const row of planned) {
  console.log(`${row.roleName} ← ${row.briefTitle} (position ${row.position})`);
}

if (isDryRun) {
  console.log(`\nDry run: ${planned.length} role briefs would be added.`);
  process.exit(0);
}

// Conflict-free on (role, brief), so a brief somebody attached while this ran
// is kept where they put it and a re-run adds nothing twice.
const inserted = await db
  .insert(roleBrief)
  .values(
    planned.map((row) => ({
      organizationId: row.organizationId,
      roleId: row.roleId,
      briefId: row.briefId,
      position: row.position,
    })),
  )
  .onConflictDoNothing()
  .returning({ id: roleBrief.id });
console.log(`\nAdded ${inserted.length} of ${planned.length} role briefs.`);

export {};
