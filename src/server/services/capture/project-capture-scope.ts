import { eq, getTableColumns, inArray, type SQL, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import {
  CAPTURE_PROJECTION_WRITE_BATCH_SIZE,
  CAPTURE_PROJECTOR_VERSION,
} from "@/lib/constants/capture";
import { computeCaptureFeatures } from "@/lib/helpers/capture-features/compute-capture-features";
import { diffScopeProjection } from "@/lib/helpers/capture-projector/diff-scope-projection";
import { projectScope } from "@/lib/helpers/capture-projector/project-scope";
import { splitIntoBatches } from "@/lib/helpers/common/split-into-batches";
import type {
  CaptureBodyContents,
  CaptureProjectionCounts,
  CaptureRowDiff,
  LoadedScopeProjection,
  ScopeProjectionDiff,
} from "@/lib/types/capture";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  agentSession,
  agentSpan,
  agentTurn,
  captureAnnotation,
  captureBody,
  captureCommit,
  captureScope,
  captureStream,
  codeChange,
  humanAction,
  mediaCoverage,
} from "@/server/db/schema";
import { loadScopeProjectionInput } from "@/server/services/capture/load-scope-projection-input";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProjectCaptureScopeInput = {
  scopeId: string;
  database?: DbOrTransaction;
};

type CaptureRowTable = PgTable & { id: PgColumn };

type UpsertCaptureRowsInput<TTable extends CaptureRowTable> = {
  transaction: DbOrTransaction;
  table: TTable;
  rows: TTable["$inferInsert"][];
};

type DeleteCaptureRowsInput = {
  transaction: DbOrTransaction;
  table: CaptureRowTable;
  ids: readonly string[];
};

type WriteScopeProjectionInput = {
  scopeId: string;
  loaded: LoadedScopeProjection;
  diff: ScopeProjectionDiff;
  bodies: CaptureBodyContents;
  /** How many of each transcript stream's events matched no turn. */
  unmatchedCountByStreamId: Record<string, number>;
  transaction: DbOrTransaction;
};

type InsertProjectionBodiesInput = {
  scopeId: string;
  loaded: LoadedScopeProjection;
  diff: ScopeProjectionDiff;
  bodies: CaptureBodyContents;
  transaction: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOTHING_PROJECTED: CaptureProjectionCounts = {
  inserted: 0,
  updated: 0,
  deleted: 0,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Every column but the key takes the incoming value, so an upsert leaves the row
// exactly as projected.
function toExcludedColumns(table: CaptureRowTable): Record<string, SQL> {
  return Object.fromEntries(
    Object.entries(getTableColumns(table)).flatMap(([key, column]) =>
      key === "id" ? [] : [[key, sql`excluded.${sql.identifier(column.name)}`]],
    ),
  );
}

// Inserts and updates are one batched upsert: a projector version bump touches
// every row, which per-row updates would turn into thousands of round trips.
async function upsertCaptureRows<TTable extends CaptureRowTable>({
  transaction,
  table,
  rows,
}: UpsertCaptureRowsInput<TTable>): Promise<void> {
  for (const batch of splitIntoBatches(
    rows,
    CAPTURE_PROJECTION_WRITE_BATCH_SIZE,
  )) {
    await transaction
      .insert(table)
      .values(batch)
      .onConflictDoUpdate({ target: table.id, set: toExcludedColumns(table) });
  }
}

async function deleteCaptureRows({
  transaction,
  table,
  ids,
}: DeleteCaptureRowsInput): Promise<void> {
  for (const batch of splitIntoBatches(
    [...ids],
    CAPTURE_PROJECTION_WRITE_BATCH_SIZE,
  )) {
    await transaction.delete(table).where(inArray(table.id, batch));
  }
}

function toUpserts<Row>({ inserts, updates }: CaptureRowDiff<Row>): Row[] {
  return [...inserts, ...updates];
}

// A body a stored row already names is in the table, so a version bump that
// rewrites every row sends only the hashes that are new. Before and after texts
// go too: an absent file's empty text or an applied edit was never an L0 body.
async function insertProjectionBodies({
  scopeId,
  loaded,
  diff,
  bodies,
  transaction,
}: InsertProjectionBodiesInput): Promise<void> {
  const storedSha256s = new Set([
    ...loaded.current.turns.flatMap((turn) => [
      turn.promptSha256,
      turn.finalReplySha256,
      turn.planSha256,
    ]),
    ...loaded.current.codeChanges.flatMap((change) => [
      change.patchSha256,
      change.proposedPatchSha256,
      change.beforeSha256,
      change.afterSha256,
    ]),
  ]);
  const referenced = new Set(
    [
      ...toUpserts(diff.turns).flatMap((turn) => [
        turn.promptSha256,
        turn.finalReplySha256,
        turn.planSha256,
      ]),
      ...toUpserts(diff.codeChanges).flatMap((change) => [
        change.patchSha256,
        change.proposedPatchSha256,
        change.beforeSha256,
        change.afterSha256,
      ]),
    ].filter(
      (sha256): sha256 is string =>
        sha256 !== null && !storedSha256s.has(sha256),
    ),
  );
  const rows = [...referenced].flatMap((sha256) => {
    const content = bodies.get(sha256);
    return content === undefined ? [] : [{ scopeId, sha256, content }];
  });
  for (const batch of splitIntoBatches(
    rows,
    CAPTURE_PROJECTION_WRITE_BATCH_SIZE,
  )) {
    await transaction.insert(captureBody).values(batch).onConflictDoNothing();
  }
}

// Bodies and parents are written before children and deleted after them, so no
// foreign key ever points at a missing row and no cascade removes a kept row.
async function writeScopeProjection({
  scopeId,
  loaded,
  diff,
  bodies,
  unmatchedCountByStreamId,
  transaction,
}: WriteScopeProjectionInput): Promise<void> {
  await insertProjectionBodies({
    scopeId,
    loaded,
    diff,
    bodies,
    transaction,
  });
  await upsertCaptureRows({
    transaction,
    table: agentSession,
    rows: toUpserts(diff.sessions).toSorted(
      (left, right) =>
        Number(left.parentSessionId !== null) -
        Number(right.parentSessionId !== null),
    ),
  });
  await upsertCaptureRows({
    transaction,
    table: agentTurn,
    rows: toUpserts(diff.turns),
  });
  await upsertCaptureRows({
    transaction,
    table: agentSpan,
    rows: toUpserts(diff.spans),
  });
  await upsertCaptureRows({
    transaction,
    table: codeChange,
    rows: toUpserts(diff.codeChanges),
  });
  await upsertCaptureRows({
    transaction,
    table: captureCommit,
    rows: toUpserts(diff.commits),
  });
  await upsertCaptureRows({
    transaction,
    table: mediaCoverage,
    rows: toUpserts(diff.mediaCoverage),
  });
  await upsertCaptureRows({
    transaction,
    table: humanAction,
    rows: toUpserts(diff.humanActions),
  });
  await upsertCaptureRows({
    transaction,
    table: captureAnnotation,
    rows: toUpserts(diff.annotations),
  });

  await deleteCaptureRows({
    transaction,
    table: captureAnnotation,
    ids: diff.annotations.deleteIds,
  });
  await deleteCaptureRows({
    transaction,
    table: humanAction,
    ids: diff.humanActions.deleteIds,
  });
  await deleteCaptureRows({
    transaction,
    table: mediaCoverage,
    ids: diff.mediaCoverage.deleteIds,
  });
  await deleteCaptureRows({
    transaction,
    table: captureCommit,
    ids: diff.commits.deleteIds,
  });
  await deleteCaptureRows({
    transaction,
    table: codeChange,
    ids: diff.codeChanges.deleteIds,
  });
  await deleteCaptureRows({
    transaction,
    table: agentSpan,
    ids: diff.spans.deleteIds,
  });
  await deleteCaptureRows({
    transaction,
    table: agentTurn,
    ids: diff.turns.deleteIds,
  });
  await deleteCaptureRows({
    transaction,
    table: agentSession,
    ids: diff.sessions.deleteIds,
  });

  const projectedAt = new Date();
  for (const { streamId, maxIngestOrdinal } of loaded.streamWatermarks) {
    await transaction
      .update(captureStream)
      .set({
        projectedEventCount: maxIngestOrdinal,
        projectedUnmatchedCount: unmatchedCountByStreamId[streamId] ?? 0,
        projectedVersion: CAPTURE_PROJECTOR_VERSION,
        projectedAt,
      })
      .where(eq(captureStream.id, streamId));
  }
  await transaction
    .update(captureScope)
    .set({
      projectedVersion: CAPTURE_PROJECTOR_VERSION,
      projectedAt,
      projectedRecordingSegmentCount: loaded.recordingSegmentCount,
      projectedCommitCount: loaded.commitCount,
    })
    .where(eq(captureScope.id, scopeId));
}

function countDiff(diff: ScopeProjectionDiff): CaptureProjectionCounts {
  return Object.values(diff).reduce<CaptureProjectionCounts>(
    (counts, { inserts, updates, deleteIds }) => ({
      inserted: counts.inserted + inserts.length,
      updated: counts.updated + updates.length,
      deleted: counts.deleted + deleteIds.length,
    }),
    NOTHING_PROJECTED,
  );
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The write locks the scope against deletion first, so a scope gone by then writes
// nothing; a caught-up scope still gets its watermark stamped.
/** Rebuild a capture scope's L1 rows and live rule metrics from its raw events. */
export async function projectCaptureScope({
  scopeId,
  database = db,
}: ProjectCaptureScopeInput): Promise<CaptureProjectionCounts> {
  const loaded = await loadScopeProjectionInput({ scopeId, database });
  if (loaded === null) return NOTHING_PROJECTED;

  const { rows, bodies, scopeSpan, unmatchedCountByStreamId } =
    await projectScope(loaded.input);
  const annotations = await computeCaptureFeatures({
    scopeId,
    sessionRecordId: null,
    rows,
    scopeSpan,
    capabilities: [
      ...new Set(
        loaded.input.streams.flatMap(({ capabilities }) => capabilities),
      ),
    ],
  });
  const diff = diffScopeProjection({
    current: loaded.current,
    next: { ...rows, annotations },
  });

  return database.transaction(async (transaction) => {
    const [scope] = await transaction
      .select({ id: captureScope.id })
      .from(captureScope)
      .where(eq(captureScope.id, scopeId))
      .for("key share");
    if (!scope) return NOTHING_PROJECTED;

    await writeScopeProjection({
      scopeId,
      loaded,
      diff,
      bodies,
      unmatchedCountByStreamId,
      transaction,
    });
    return countDiff(diff);
  });
}
