import { and, asc, gt, isNull, lt, or } from "drizzle-orm";
import {
  CAPTURE_PROJECTOR_VERSION,
  CAPTURE_REPLAY_PAGE_SIZE,
} from "@/lib/constants/capture";
import type { StaleCaptureScopePage } from "@/lib/types/capture";
import { db, type DbOrTransaction } from "@/server/db/client";
import { captureScope } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListStaleCaptureScopesInput = {
  /** The cursor a previous page returned, or null for the first page. */
  afterScopeId: string | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Keyset by id, so a scope a replay projects mid-walk never shifts the pages
// after it. A scope never projected has no version, which counts as stale.
/** List one page of capture scopes not yet projected by the current projector. */
export async function listStaleCaptureScopes({
  afterScopeId,
  database = db,
}: ListStaleCaptureScopesInput): Promise<StaleCaptureScopePage> {
  const rows = await database
    .select({ id: captureScope.id })
    .from(captureScope)
    .where(
      and(
        or(
          isNull(captureScope.projectedVersion),
          lt(captureScope.projectedVersion, CAPTURE_PROJECTOR_VERSION),
        ),
        afterScopeId === null ? undefined : gt(captureScope.id, afterScopeId),
      ),
    )
    .orderBy(asc(captureScope.id))
    .limit(CAPTURE_REPLAY_PAGE_SIZE);
  const scopeIds = rows.map(({ id }) => id);
  return {
    scopeIds,
    nextCursor:
      scopeIds.length === CAPTURE_REPLAY_PAGE_SIZE
        ? (scopeIds.at(-1) ?? null)
        : null,
  };
}
