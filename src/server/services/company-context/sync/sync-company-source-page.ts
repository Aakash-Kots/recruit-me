import { and, count, eq, inArray } from "drizzle-orm";
import {
  COMPANY_DOCUMENT_MAX_PER_ORGANIZATION,
  COMPANY_SOURCE_DOCUMENT_LIMIT_MESSAGE,
  COMPANY_SOURCE_MAX_CHANGES_PER_PAGE,
  COMPANY_SOURCE_RESYNC_INTERVAL_MS,
  COMPANY_SOURCE_SYNC_LEASE_MS,
} from "@/lib/constants/company-context";
import { INNGEST_EVENT_COMPANY_DOCUMENT_INGEST } from "@/lib/constants/inngest-events";
import {
  CompanyDocumentType,
  CompanySourceStatus,
  CompanySourceSyncPageOutcome,
  SourceSyncMode,
} from "@/lib/enums/company-context";
import { ValidationError } from "@/lib/errors/common";
import {
  CompanyDocumentNotFoundError,
  CompanySourceChangePageInvalidError,
  CompanySourceReauthRequiredError,
  UrlSourceDisallowedByRobotsError,
} from "@/lib/errors/company-context";
import { PublicUrlBlockedError } from "@/lib/errors/public-fetch";
import { selectDocumentsToIngest } from "@/lib/helpers/company-context/select-documents-to-ingest";
import { toCompanyDocumentStatus } from "@/lib/helpers/company-context/to-company-document-status";
import { toCompanySourceKind } from "@/lib/helpers/company-context/to-company-source-kind";
import { toCompanySourceStatus } from "@/lib/helpers/company-context/to-company-source-status";
import type {
  CompanySourceRecord,
  SourceChangePage,
  SourceDocumentRef,
  SyncCompanySourcePageResult,
} from "@/lib/types/company-context";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companyDocument, companySource } from "@/server/db/schema";
import { inngest } from "@/server/inngest";
import { deleteCompanyDocument } from "@/server/services/company-context/delete-company-document";
import { COMPANY_SOURCE_ADAPTERS } from "@/server/services/company-context/sources/company-source-adapters";
import { recordCompanySourceFailure } from "@/server/services/company-context/sync/record-company-source-failure";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SyncCompanySourcePageInput = {
  sourceId: string;
  /** Null for a kick; a continuation carries the version it was sent after. */
  expectedCursorVersion: number | null;
  /** The page run's id; a retried step re-sends the same ingest ids, which Inngest drops. */
  syncRunId: string;
  database?: DbOrTransaction;
};

type LoadedCompanySource = CompanySourceRecord & {
  syncCursorVersion: number;
  lastSyncError: string | null;
};

type UpsertListedRefsInput = {
  source: LoadedCompanySource;
  upserts: SourceDocumentRef[];
  database: DbOrTransaction;
};

/** A document the page enqueues, and the listing date recorded once it is sent. */
type EnqueuedDocument = {
  documentId: string;
  listedUpdatedAt: Date;
};

type UpsertedRefs = {
  enqueued: EnqueuedDocument[];
  skipped: number;
  /** Documents the workspace can still take after this page's inserts. */
  remainingCapacity: number;
};

type DeleteRemovedDocumentsInput = {
  source: LoadedCompanySource;
  externalIds: string[];
  database: DbOrTransaction;
};

type AdvanceCompanySourceCursorInput = {
  source: LoadedCompanySource;
  page: SourceChangePage;
  upserted: UpsertedRefs;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Failures that say something about the source itself, recorded for people rather
// than retried. Everything else propagates and Inngest retries it.
function isRecordableSyncFailure(
  error: unknown,
): error is
  | CompanySourceReauthRequiredError
  | UrlSourceDisallowedByRobotsError
  | PublicUrlBlockedError
  | ValidationError {
  return (
    error instanceof CompanySourceReauthRequiredError ||
    error instanceof UrlSourceDisallowedByRobotsError ||
    error instanceof PublicUrlBlockedError ||
    error instanceof ValidationError
  );
}

async function loadCompanySource(
  sourceId: string,
  database: DbOrTransaction,
): Promise<LoadedCompanySource | null> {
  const [row] = await database
    .select({
      id: companySource.id,
      organizationId: companySource.organizationId,
      kind: companySource.kind,
      config: companySource.config,
      syncCursor: companySource.syncCursor,
      status: companySource.status,
      syncCursorVersion: companySource.syncCursorVersion,
      lastSyncError: companySource.lastSyncError,
    })
    .from(companySource)
    .where(eq(companySource.id, sourceId))
    .limit(1);
  if (row === undefined) return null;
  return {
    ...row,
    kind: toCompanySourceKind(row.kind),
    status: toCompanySourceStatus(row.status),
  };
}

// Deduped on externalId, last listing wins; a deletion that is also an upsert is dropped.
function validateChangePage(page: SourceChangePage): SourceChangePage {
  if (page.upserts.length + page.deletions.length > COMPANY_SOURCE_MAX_CHANGES_PER_PAGE) {
    throw new CompanySourceChangePageInvalidError();
  }
  const upserts = [...new Map(page.upserts.map((ref) => [ref.externalId, ref])).values()];
  const upsertedIds = new Set(upserts.map((ref) => ref.externalId));
  return {
    ...page,
    upserts,
    deletions: [...new Set(page.deletions)].filter((externalId) => !upsertedIds.has(externalId)),
  };
}

// Existing rows keep their status: resetting one would break a running ingest's
// processing guard. listedUpdatedAt is written only after the ingest is sent, so a
// crash between the two re-selects the document on the retry.
async function upsertListedRefs({
  source,
  upserts,
  database,
}: UpsertListedRefsInput): Promise<UpsertedRefs> {
  return database.transaction(async (transaction) => {
    const existing =
      upserts.length === 0
        ? []
        : await transaction
            .select({
              id: companyDocument.id,
              externalId: companyDocument.externalId,
              status: companyDocument.status,
              listedUpdatedAt: companyDocument.listedUpdatedAt,
            })
            .from(companyDocument)
            .where(
              and(
                eq(companyDocument.sourceId, source.id),
                inArray(
                  companyDocument.externalId,
                  upserts.map((ref) => ref.externalId),
                ),
              ),
            );
    const existingByExternalId = new Map(
      existing.map((document) => [
        document.externalId,
        { ...document, status: toCompanyDocumentStatus(document.status) },
      ]),
    );
    const selected = selectDocumentsToIngest({
      refs: upserts,
      existing: [...existingByExternalId.values()],
    });

    const [documents] = await transaction
      .select({ total: count() })
      .from(companyDocument)
      .where(eq(companyDocument.organizationId, source.organizationId));
    const capacity = Math.max(0, COMPANY_DOCUMENT_MAX_PER_ORGANIZATION - (documents?.total ?? 0));
    const newRefs = selected.filter((ref) => !existingByExternalId.has(ref.externalId));
    const insertedRefs = newRefs.slice(0, capacity);

    // A conflict means a concurrent chain inserted the row, and that chain enqueues it.
    const inserted =
      insertedRefs.length === 0
        ? []
        : await transaction
            .insert(companyDocument)
            .values(
              insertedRefs.map((ref) => ({
                organizationId: source.organizationId,
                sourceId: source.id,
                externalId: ref.externalId,
                title: ref.title ?? ref.externalId,
                uri: ref.uri ?? null,
                documentType: CompanyDocumentType.Other,
                sourceUpdatedAt: ref.sourceUpdatedAt,
              })),
            )
            .onConflictDoNothing()
            .returning({ id: companyDocument.id, externalId: companyDocument.externalId });

    const changed = selected.flatMap((ref) => {
      const document = existingByExternalId.get(ref.externalId);
      return document === undefined ? [] : [{ ref, documentId: document.id }];
    });
    for (const { ref, documentId } of changed) {
      if (ref.title === undefined && ref.uri === undefined) continue;
      await transaction
        .update(companyDocument)
        .set({
          ...(ref.title === undefined ? {} : { title: ref.title }),
          ...(ref.uri === undefined ? {} : { uri: ref.uri }),
        })
        .where(eq(companyDocument.id, documentId));
    }

    const listedAtByExternalId = new Map(
      upserts.map((ref) => [ref.externalId, ref.sourceUpdatedAt]),
    );
    return {
      enqueued: [
        ...inserted.map((document) => ({
          documentId: document.id,
          listedUpdatedAt: listedAtByExternalId.get(document.externalId) ?? new Date(),
        })),
        ...changed.map(({ ref, documentId }) => ({
          documentId,
          listedUpdatedAt: ref.sourceUpdatedAt,
        })),
      ],
      skipped: newRefs.length - insertedRefs.length,
      remainingCapacity: capacity - inserted.length,
    };
  });
}

// Through the document service, so whatever it cascades to covers tombstones too.
async function deleteRemovedDocuments({
  source,
  externalIds,
  database,
}: DeleteRemovedDocumentsInput): Promise<number> {
  if (externalIds.length === 0) return 0;
  const removed = await database
    .select({ id: companyDocument.id })
    .from(companyDocument)
    .where(
      and(
        eq(companyDocument.sourceId, source.id),
        inArray(companyDocument.externalId, externalIds),
      ),
    );
  let deletedCount = 0;
  for (const document of removed) {
    try {
      await deleteCompanyDocument({
        organizationId: source.organizationId,
        documentId: document.id,
        database,
      });
      deletedCount += 1;
    } catch (error) {
      if (!(error instanceof CompanyDocumentNotFoundError)) throw error;
    }
  }
  return deletedCount;
}

// The single writer of syncCursor, compare-and-set on its version: zero rows means
// another chain moved the cursor first.
async function advanceCompanySourceCursor({
  source,
  page,
  upserted,
  database,
}: AdvanceCompanySourceCursorInput): Promise<boolean> {
  const now = Date.now();
  const resyncIntervalMs = COMPANY_SOURCE_RESYNC_INTERVAL_MS[source.kind];
  const isLimitReached =
    upserted.skipped > 0 ||
    (upserted.remainingCapacity === 0 &&
      source.lastSyncError === COMPANY_SOURCE_DOCUMENT_LIMIT_MESSAGE);
  const lifecycle = page.hasMore
    ? {
        status: CompanySourceStatus.Syncing,
        nextSyncAt: new Date(now + COMPANY_SOURCE_SYNC_LEASE_MS),
        ...(upserted.skipped > 0 ? { lastSyncError: COMPANY_SOURCE_DOCUMENT_LIMIT_MESSAGE } : {}),
      }
    : {
        status: CompanySourceStatus.Idle,
        lastSyncedAt: new Date(now),
        lastSyncError: isLimitReached ? COMPANY_SOURCE_DOCUMENT_LIMIT_MESSAGE : null,
        nextSyncAt: resyncIntervalMs === null ? null : new Date(now + resyncIntervalMs),
      };

  return database.transaction(async (transaction) => {
    for (const document of upserted.enqueued) {
      await transaction
        .update(companyDocument)
        .set({ listedUpdatedAt: document.listedUpdatedAt })
        .where(eq(companyDocument.id, document.documentId));
    }
    const advanced = await transaction
      .update(companySource)
      .set({
        syncCursor: page.nextCursor,
        syncCursorVersion: source.syncCursorVersion + 1,
        ...lifecycle,
      })
      .where(
        and(
          eq(companySource.id, source.id),
          eq(companySource.syncCursorVersion, source.syncCursorVersion),
        ),
      )
      .returning({ id: companySource.id });
    return advanced.length > 0;
  });
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * One bounded page of a pull sync: list, upsert, delete, enqueue ingests, then advance
 * the cursor last, so a crash anywhere before it replays the page idempotently.
 */
export async function syncCompanySourcePage({
  sourceId,
  expectedCursorVersion,
  syncRunId,
  database = db,
}: SyncCompanySourcePageInput): Promise<SyncCompanySourcePageResult> {
  const source = await loadCompanySource(sourceId, database);
  if (source === null) return { outcome: CompanySourceSyncPageOutcome.NotSyncable };
  const adapter = COMPANY_SOURCE_ADAPTERS[source.kind];
  if (adapter.mode === SourceSyncMode.Push) {
    return { outcome: CompanySourceSyncPageOutcome.NotSyncable };
  }
  if (source.status === CompanySourceStatus.ReauthRequired) {
    return { outcome: CompanySourceSyncPageOutcome.ReauthRequired };
  }
  if (expectedCursorVersion !== null && expectedCursorVersion !== source.syncCursorVersion) {
    return { outcome: CompanySourceSyncPageOutcome.Superseded };
  }

  let listed: SourceChangePage;
  try {
    listed = await adapter.listChanges({
      source,
      cursor: source.syncCursor,
      getAccessToken: null,
    });
  } catch (error) {
    if (!isRecordableSyncFailure(error)) throw error;
    await recordCompanySourceFailure({ sourceId, error, database });
    return {
      outcome:
        error instanceof CompanySourceReauthRequiredError
          ? CompanySourceSyncPageOutcome.ReauthRequired
          : CompanySourceSyncPageOutcome.Failed,
    };
  }
  const page = validateChangePage(listed);

  const upserted = await upsertListedRefs({ source, upserts: page.upserts, database });
  const deleted = await deleteRemovedDocuments({
    source,
    externalIds: page.deletions,
    database,
  });
  if (upserted.enqueued.length > 0) {
    await inngest.send(
      upserted.enqueued.map((document) => ({
        id: `company-document-ingest-${document.documentId}-${syncRunId}`,
        name: INNGEST_EVENT_COMPANY_DOCUMENT_INGEST,
        data: {
          organizationId: source.organizationId,
          sourceId: source.id,
          documentId: document.documentId,
        },
      })),
    );
  }

  const isAdvanced = await advanceCompanySourceCursor({ source, page, upserted, database });
  if (!isAdvanced) return { outcome: CompanySourceSyncPageOutcome.Superseded };
  return {
    outcome: page.hasMore
      ? CompanySourceSyncPageOutcome.Continued
      : CompanySourceSyncPageOutcome.Completed,
    cursorVersion: source.syncCursorVersion + 1,
    counts: {
      upserted: page.upserts.length,
      enqueued: upserted.enqueued.length,
      deleted,
      skipped: upserted.skipped,
    },
  };
}
