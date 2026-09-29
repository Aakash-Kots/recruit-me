import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  COMPANY_DOCUMENT_MAX_PER_ORGANIZATION,
  COMPANY_SOURCE_DOCUMENT_LIMIT_MESSAGE,
} from "@/lib/constants/company-context";
import { INNGEST_EVENT_COMPANY_DOCUMENT_INGEST } from "@/lib/constants/inngest-events";
import {
  CompanyDocumentStatus,
  CompanyDocumentType,
  CompanySourceKind,
  CompanySourceStatus,
  CompanySourceSyncPageOutcome,
  UrlSourceMode,
} from "@/lib/enums/company-context";
import { UrlSourceDisallowedByRobotsError } from "@/lib/errors/company-context";
import type { SourceChangePage } from "@/lib/types/company-context";
import { syncCompanySourcePage } from "@/server/services/company-context/sync/sync-company-source-page";
import {
  createRecordingDatabase,
  type RecordedQuery,
  RecordedOperation,
  toWhereParams,
  withRecordedTransaction,
} from "../_recording-database";

const { listChangesMock, deleteCompanyDocumentMock, inngestSendMock } = vi.hoisted(() => ({
  listChangesMock: vi.fn(),
  deleteCompanyDocumentMock: vi.fn(),
  inngestSendMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/inngest", () => ({ inngest: { send: inngestSendMock } }));
vi.mock("@/server/services/company-context/delete-company-document", () => ({
  deleteCompanyDocument: deleteCompanyDocumentMock,
}));
vi.mock("@/server/services/company-context/sources/company-source-adapters", () => ({
  COMPANY_SOURCE_ADAPTERS: {
    upload: { mode: "push" },
    url: { mode: "pull", listChanges: listChangesMock },
  },
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SourceRowOverrides = {
  kind?: CompanySourceKind;
  status?: CompanySourceStatus;
  lastSyncError?: string | null;
};

type SyncResponses = {
  source: unknown[];
  existing?: unknown[];
  documentCount?: number;
  inserted?: unknown[];
  removed?: unknown[];
  /** Rows the cursor compare-and-set returns; empty means another chain won. */
  advanced?: unknown[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SOURCE_ID = "src_1";
const ORGANIZATION_ID = "org_1";
const SYNC_RUN_ID = "run_1";
const CURSOR_VERSION = 4;
const LISTED_AT = new Date("2026-09-01T00:00:00.000Z");
const RELISTED_AT = new Date("2026-09-20T00:00:00.000Z");

const NEXT_CURSOR = { passId: "pass_1" };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toSourceRow(overrides: SourceRowOverrides = {}) {
  return {
    id: SOURCE_ID,
    organizationId: ORGANIZATION_ID,
    kind: overrides.kind ?? CompanySourceKind.Url,
    config: {
      kind: CompanySourceKind.Url,
      url: "https://acme.com/",
      mode: UrlSourceMode.Crawl,
      maxDepth: 2,
      maxPages: 50,
      includePathPrefix: null,
      documentType: CompanyDocumentType.Page,
    },
    syncCursor: null,
    status: overrides.status ?? CompanySourceStatus.Syncing,
    syncCursorVersion: CURSOR_VERSION,
    lastSyncError: overrides.lastSyncError ?? null,
  };
}

function toChangePage(page: Partial<SourceChangePage>): SourceChangePage {
  return { upserts: [], deletions: [], nextCursor: NEXT_CURSOR, hasMore: false, ...page };
}

// Company document selects arrive in a fixed order: existing rows, the org count,
// then the ids of removed pages.
function createSyncDatabase(responses: SyncResponses) {
  const documentSelects = [
    ...(responses.existing === undefined ? [] : [responses.existing]),
    [{ total: responses.documentCount ?? 0 }],
    ...(responses.removed === undefined ? [] : [responses.removed]),
  ];
  const recording = createRecordingDatabase((query) => {
    if (query.operation === RecordedOperation.Select && query.table === "company_source") {
      return responses.source;
    }
    if (query.operation === RecordedOperation.Select && query.table === "company_document") {
      return documentSelects.shift() ?? [];
    }
    if (query.operation === RecordedOperation.Insert) return responses.inserted ?? [];
    if (query.operation === RecordedOperation.Update && query.table === "company_source") {
      return responses.advanced ?? [{ id: SOURCE_ID }];
    }
    return [];
  });
  return { ...recording, database: withRecordedTransaction(recording.database) };
}

function findSourceUpdate(queries: RecordedQuery[]): RecordedQuery | undefined {
  return queries.findLast(
    (query) => query.operation === RecordedOperation.Update && query.table === "company_source",
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("syncCompanySourcePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("inserts new pages, enqueues them with the run id, then advances the cursor last", async () => {
    listChangesMock.mockResolvedValue(
      toChangePage({
        upserts: [{ externalId: "https://acme.com/", sourceUpdatedAt: LISTED_AT, title: "Acme" }],
        hasMore: true,
      }),
    );
    const { database, queries } = createSyncDatabase({
      source: [toSourceRow()],
      existing: [],
      inserted: [{ id: "doc_1", externalId: "https://acme.com/" }],
    });

    const result = await syncCompanySourcePage({
      sourceId: SOURCE_ID,
      expectedCursorVersion: CURSOR_VERSION,
      syncRunId: SYNC_RUN_ID,
      database,
    });

    expect(result).toEqual({
      outcome: CompanySourceSyncPageOutcome.Continued,
      cursorVersion: CURSOR_VERSION + 1,
      counts: { upserted: 1, enqueued: 1, deleted: 0, skipped: 0 },
    });
    expect(inngestSendMock).toHaveBeenCalledWith([
      {
        id: `company-document-ingest-doc_1-${SYNC_RUN_ID}`,
        name: INNGEST_EVENT_COMPANY_DOCUMENT_INGEST,
        data: { organizationId: ORGANIZATION_ID, sourceId: SOURCE_ID, documentId: "doc_1" },
      },
    ]);

    const recorded = queries();
    const insert = recorded.find((query) => query.operation === RecordedOperation.Insert);
    expect(insert?.values).toEqual([
      expect.objectContaining({
        externalId: "https://acme.com/",
        title: "Acme",
        documentType: CompanyDocumentType.Other,
        sourceUpdatedAt: LISTED_AT,
      }),
    ]);
    expect(recorded.at(-1)).toBe(findSourceUpdate(recorded));
    expect(recorded.at(-2)?.set).toEqual({ listedUpdatedAt: LISTED_AT });
    expect(findSourceUpdate(recorded)?.set).toMatchObject({
      syncCursor: NEXT_CURSOR,
      syncCursorVersion: CURSOR_VERSION + 1,
      status: CompanySourceStatus.Syncing,
    });
    expect(toWhereParams(findSourceUpdate(recorded) as RecordedQuery)).toEqual([
      SOURCE_ID,
      CURSOR_VERSION,
    ]);
  });

  test("re-enqueues a relisted page without resetting its status", async () => {
    listChangesMock.mockResolvedValue(
      toChangePage({
        upserts: [{ externalId: "https://acme.com/a", sourceUpdatedAt: RELISTED_AT, title: "A" }],
      }),
    );
    const { database, queries } = createSyncDatabase({
      source: [toSourceRow()],
      existing: [
        {
          id: "doc_a",
          externalId: "https://acme.com/a",
          status: CompanyDocumentStatus.Indexed,
          listedUpdatedAt: LISTED_AT,
        },
      ],
    });

    const result = await syncCompanySourcePage({
      sourceId: SOURCE_ID,
      expectedCursorVersion: null,
      syncRunId: SYNC_RUN_ID,
      database,
    });

    expect(result).toMatchObject({
      outcome: CompanySourceSyncPageOutcome.Completed,
      counts: { enqueued: 1 },
    });
    const documentUpdates = queries().filter(
      (query) => query.operation === RecordedOperation.Update && query.table === "company_document",
    );
    expect(documentUpdates.map((query) => query.set)).toEqual([
      { title: "A" },
      { listedUpdatedAt: RELISTED_AT },
    ]);
    expect(queries().some((query) => query.operation === RecordedOperation.Insert)).toBe(false);
  });

  test("skips a page whose listing date is unchanged", async () => {
    listChangesMock.mockResolvedValue(
      toChangePage({
        upserts: [{ externalId: "https://acme.com/a", sourceUpdatedAt: LISTED_AT }],
      }),
    );
    const { database } = createSyncDatabase({
      source: [toSourceRow()],
      existing: [
        {
          id: "doc_a",
          externalId: "https://acme.com/a",
          status: CompanyDocumentStatus.Indexed,
          listedUpdatedAt: LISTED_AT,
        },
      ],
    });

    const result = await syncCompanySourcePage({
      sourceId: SOURCE_ID,
      expectedCursorVersion: null,
      syncRunId: SYNC_RUN_ID,
      database,
    });

    expect(result).toMatchObject({ counts: { enqueued: 0 } });
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("clamps new pages to the workspace document limit and warns on the source", async () => {
    listChangesMock.mockResolvedValue(
      toChangePage({
        upserts: [
          { externalId: "https://acme.com/a", sourceUpdatedAt: LISTED_AT },
          { externalId: "https://acme.com/b", sourceUpdatedAt: LISTED_AT },
          { externalId: "https://acme.com/c", sourceUpdatedAt: LISTED_AT },
        ],
      }),
    );
    const { database, queries } = createSyncDatabase({
      source: [toSourceRow()],
      existing: [],
      documentCount: COMPANY_DOCUMENT_MAX_PER_ORGANIZATION - 1,
      inserted: [{ id: "doc_a", externalId: "https://acme.com/a" }],
    });

    const result = await syncCompanySourcePage({
      sourceId: SOURCE_ID,
      expectedCursorVersion: null,
      syncRunId: SYNC_RUN_ID,
      database,
    });

    expect(result).toMatchObject({ counts: { enqueued: 1, skipped: 2 } });
    const insert = queries().find((query) => query.operation === RecordedOperation.Insert);
    expect(insert?.values).toHaveLength(1);
    expect(findSourceUpdate(queries())?.set).toMatchObject({
      status: CompanySourceStatus.Idle,
      lastSyncError: COMPANY_SOURCE_DOCUMENT_LIMIT_MESSAGE,
    });
  });

  test("removes tombstoned pages through the document service", async () => {
    listChangesMock.mockResolvedValue(toChangePage({ deletions: ["https://acme.com/gone"] }));
    const { database } = createSyncDatabase({
      source: [toSourceRow()],
      removed: [{ id: "doc_gone" }],
    });

    const result = await syncCompanySourcePage({
      sourceId: SOURCE_ID,
      expectedCursorVersion: null,
      syncRunId: SYNC_RUN_ID,
      database,
    });

    expect(result).toMatchObject({ counts: { deleted: 1 } });
    expect(deleteCompanyDocumentMock).toHaveBeenCalledWith({
      organizationId: ORGANIZATION_ID,
      documentId: "doc_gone",
      database,
    });
  });

  test("is superseded when the continuation's version is stale", async () => {
    const { database } = createSyncDatabase({ source: [toSourceRow()] });

    const result = await syncCompanySourcePage({
      sourceId: SOURCE_ID,
      expectedCursorVersion: CURSOR_VERSION - 1,
      syncRunId: SYNC_RUN_ID,
      database,
    });

    expect(result).toEqual({ outcome: CompanySourceSyncPageOutcome.Superseded });
    expect(listChangesMock).not.toHaveBeenCalled();
  });

  test("is superseded when another chain advances the cursor first", async () => {
    listChangesMock.mockResolvedValue(toChangePage({}));
    const { database } = createSyncDatabase({ source: [toSourceRow()], advanced: [] });

    const result = await syncCompanySourcePage({
      sourceId: SOURCE_ID,
      expectedCursorVersion: CURSOR_VERSION,
      syncRunId: SYNC_RUN_ID,
      database,
    });

    expect(result).toEqual({ outcome: CompanySourceSyncPageOutcome.Superseded });
  });

  test("records a robots refusal on the source and leaves the cursor alone", async () => {
    listChangesMock.mockRejectedValue(new UrlSourceDisallowedByRobotsError());
    const { database, queries } = createSyncDatabase({ source: [toSourceRow()] });

    const result = await syncCompanySourcePage({
      sourceId: SOURCE_ID,
      expectedCursorVersion: null,
      syncRunId: SYNC_RUN_ID,
      database,
    });

    expect(result).toEqual({ outcome: CompanySourceSyncPageOutcome.Failed });
    const update = findSourceUpdate(queries());
    expect(update?.set).toMatchObject({ status: CompanySourceStatus.Error });
    expect(update?.set).not.toHaveProperty("syncCursor");
  });

  test("rethrows a transient listing failure for Inngest to retry", async () => {
    listChangesMock.mockRejectedValue(new Error("socket hang up"));
    const { database } = createSyncDatabase({ source: [toSourceRow()] });

    await expect(
      syncCompanySourcePage({
        sourceId: SOURCE_ID,
        expectedCursorVersion: null,
        syncRunId: SYNC_RUN_ID,
        database,
      }),
    ).rejects.toThrow("socket hang up");
  });

  test("does not sync a push source, a deleted source or one awaiting reauth", async () => {
    const cases = [
      {
        rows: [toSourceRow({ kind: CompanySourceKind.Upload })],
        outcome: CompanySourceSyncPageOutcome.NotSyncable,
      },
      { rows: [], outcome: CompanySourceSyncPageOutcome.NotSyncable },
      {
        rows: [toSourceRow({ status: CompanySourceStatus.ReauthRequired })],
        outcome: CompanySourceSyncPageOutcome.ReauthRequired,
      },
    ];
    for (const { rows, outcome } of cases) {
      const { database } = createSyncDatabase({ source: rows });
      const result = await syncCompanySourcePage({
        sourceId: SOURCE_ID,
        expectedCursorVersion: null,
        syncRunId: SYNC_RUN_ID,
        database,
      });
      expect(result.outcome).toBe(outcome);
    }
    expect(listChangesMock).not.toHaveBeenCalled();
  });
});
