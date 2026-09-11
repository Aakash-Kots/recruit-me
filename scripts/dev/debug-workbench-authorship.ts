import { desc, eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { assessmentCommit, assessmentRepository } from "@/server/db/schema";
import { parseArgs } from "node:util";

// Read-only: shows what the push webhook actually ingested, so a missing row and
// a row with the wrong authorship are not confused for each other.

const { values } = parseArgs({
  options: { assessment: { type: "string" } },
  strict: true,
});

const rows = await db
  .select({
    sha: assessmentCommit.sha,
    message: assessmentCommit.message,
    isCandidateAuthored: assessmentCommit.isCandidateAuthored,
    isBaseline: assessmentCommit.isBaseline,
    committedAt: assessmentCommit.committedAt,
    repository: assessmentRepository.fullName,
    assessmentId: assessmentRepository.assessmentId,
  })
  .from(assessmentCommit)
  .innerJoin(
    assessmentRepository,
    eq(assessmentCommit.assessmentRepositoryId, assessmentRepository.id),
  )
  .where(
    values.assessment === undefined
      ? undefined
      : eq(assessmentRepository.assessmentId, values.assessment),
  )
  .orderBy(desc(assessmentCommit.committedAt))
  .limit(10);

if (rows.length === 0) {
  console.log(
    "No commits ingested. Either the webhook forwarder is not running\n(`bun run webhooks:forward`) or the push event never reached Hono.",
  );
  process.exit(0);
}

for (const row of rows) {
  console.log(
    `${row.isCandidateAuthored ? "CANDIDATE" : "not-candidate"}  ${row.sha.slice(0, 8)}  ${row.isBaseline ? "[baseline] " : ""}${row.message.split("\n")[0]}`,
  );
}
