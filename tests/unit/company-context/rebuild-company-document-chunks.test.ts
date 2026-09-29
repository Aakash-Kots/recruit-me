import { describe, expect, test, vi } from "vitest";
import { CHUNK_EMBEDDING_VERSION } from "@/lib/constants/chunks";
import { CompanyDocumentType } from "@/lib/enums/company-context";
import { CompanyDocumentNotFoundError } from "@/lib/errors/company-context";
import { buildCompanyChunkFingerprint } from "@/lib/helpers/company-context/build-company-chunk-fingerprint";
import { splitMarkdownIntoChunks } from "@/lib/helpers/company-context/split-markdown-into-chunks";
import { rebuildCompanyDocumentChunks } from "@/server/services/company-context/rebuild-company-document-chunks";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  withRecordedTransaction,
} from "../_recording-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DocumentResponderInput = {
  parsedMarkdown: string | null;
  version?: number;
  existingChunks?: unknown[];
  prunedIds?: string[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MARKDOWN =
  "# Leave\n\nTwenty days a year.\n\n# Expenses\n\nKeep every receipt.";

const REUSED_PREFIX = "Handbook › Leave\nCovers annual leave.";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function respondAsDocument({
  parsedMarkdown,
  version = 3,
  existingChunks = [],
  prunedIds = [],
}: DocumentResponderInput): (query: RecordedQuery) => unknown[] {
  return (query) => {
    if (
      query.operation === RecordedOperation.Select &&
      query.table === "company_document"
    ) {
      return [
        {
          organizationId: "org-1",
          title: "Handbook",
          documentType: CompanyDocumentType.Handbook,
          parsedMarkdown,
          version,
        },
      ];
    }
    if (query.operation === RecordedOperation.Select) return existingChunks;
    if (query.operation === RecordedOperation.Delete)
      return prunedIds.map((id) => ({ id }));
    return [];
  };
}

async function fingerprintFirstChunk(): Promise<string> {
  const [first] = splitMarkdownIntoChunks(MARKDOWN);
  return buildCompanyChunkFingerprint({
    title: "Handbook",
    documentType: CompanyDocumentType.Handbook,
    headingPath: first?.headingPath ?? [],
    content: first?.content ?? "",
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("rebuildCompanyDocumentChunks", () => {
  test("throws when the document is gone", async () => {
    const { database } = createRecordingDatabase(() => []);

    await expect(
      rebuildCompanyDocumentChunks({
        documentId: "doc-1",
        version: 3,
        database,
      }),
    ).rejects.toBeInstanceOf(CompanyDocumentNotFoundError);
  });

  test("writes nothing once a newer ingest owns the document", async () => {
    const { database, queries } = createRecordingDatabase(
      respondAsDocument({ parsedMarkdown: MARKDOWN, version: 4 }),
    );

    await expect(
      rebuildCompanyDocumentChunks({
        documentId: "doc-1",
        version: 3,
        database,
      }),
    ).resolves.toEqual({
      chunkCount: 0,
      reusedContextCount: 0,
      prunedCount: 0,
    });
    expect(queries()).toHaveLength(1);
  });

  test("carries a matching situating line over and queues the rest", async () => {
    const fingerprint = await fingerprintFirstChunk();
    const { database, queries } = createRecordingDatabase(
      respondAsDocument({
        parsedMarkdown: MARKDOWN,
        existingChunks: [
          { sourceFingerprint: fingerprint, contextPrefix: REUSED_PREFIX },
        ],
      }),
    );

    const counts = await rebuildCompanyDocumentChunks({
      documentId: "doc-1",
      version: 3,
      database: withRecordedTransaction(database),
    });

    expect(counts).toEqual({
      chunkCount: 2,
      reusedContextCount: 1,
      prunedCount: 0,
    });
    const insert = queries().find(
      (query) => query.operation === RecordedOperation.Insert,
    );
    expect(insert?.values).toMatchObject([
      {
        ordinal: 0,
        organizationId: "org-1",
        contextPrefix: REUSED_PREFIX,
        sourceFingerprint: fingerprint,
        embeddingVersion: CHUNK_EMBEDDING_VERSION,
      },
      {
        ordinal: 1,
        headingPath: ["Expenses"],
        contextPrefix: "Handbook › Expenses",
        sourceFingerprint: null,
      },
    ]);
  });

  test("reports the chunks a shorter document no longer reaches", async () => {
    const { database } = createRecordingDatabase(
      respondAsDocument({
        parsedMarkdown: MARKDOWN,
        prunedIds: ["chunk-3", "chunk-4"],
      }),
    );

    await expect(
      rebuildCompanyDocumentChunks({
        documentId: "doc-1",
        version: 3,
        database: withRecordedTransaction(database),
      }),
    ).resolves.toMatchObject({ chunkCount: 2, prunedCount: 2 });
  });

  test("an emptied document inserts nothing and prunes every chunk", async () => {
    const { database, queries } = createRecordingDatabase(
      respondAsDocument({ parsedMarkdown: null, prunedIds: ["chunk-1"] }),
    );

    await expect(
      rebuildCompanyDocumentChunks({
        documentId: "doc-1",
        version: 3,
        database: withRecordedTransaction(database),
      }),
    ).resolves.toEqual({
      chunkCount: 0,
      reusedContextCount: 0,
      prunedCount: 1,
    });
    expect(
      queries().some((query) => query.operation === RecordedOperation.Insert),
    ).toBe(false);
  });
});
