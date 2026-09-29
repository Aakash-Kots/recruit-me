import { beforeEach, describe, expect, test, vi } from "vitest";
import { OPENROUTER_FREE_PROVIDER_PREFERENCES } from "@/lib/constants/openrouter";
import { LlmCallStage } from "@/lib/enums/ai";
import { CompanyDocumentType } from "@/lib/enums/company-context";
import {
  StructuredCompletionError,
  StructuredCompletionTimeoutError,
  StructuredCompletionTruncatedError,
} from "@/lib/errors/ai";
import { CompanyDocumentNotFoundError } from "@/lib/errors/company-context";
import { writeCompanyChunkContexts } from "@/server/services/company-context/write-company-chunk-contexts";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
} from "../_recording-database";

const { createStructuredCompletionMock } = vi.hoisted(() => ({
  createStructuredCompletionMock: vi.fn(),
}));

vi.mock("@/server/ai/structured-completion", () => ({
  createStructuredCompletion: createStructuredCompletionMock,
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CHUNK_IDS = ["chunk-0", "chunk-1", "chunk-2"];

const PENDING_CHUNKS = CHUNK_IDS.map((id, ordinal) => ({
  id,
  ordinal,
  headingPath: ["On-call"],
  content: `Passage ${ordinal}.`,
}));

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function respondWithPendingChunks(query: RecordedQuery): unknown[] {
  if (query.operation !== RecordedOperation.Select) return [];
  if (query.table === "company_document") {
    return [{ title: "Handbook", documentType: CompanyDocumentType.Handbook }];
  }
  return PENDING_CHUNKS;
}

function countExecutes(queries: RecordedQuery[]): number {
  return queries.filter(
    (query) => query.operation === RecordedOperation.Execute,
  ).length;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("writeCompanyChunkContexts", () => {
  beforeEach(() => {
    createStructuredCompletionMock.mockReset();
  });

  test("an empty batch touches neither the database nor the model", async () => {
    const { database, queries } = createRecordingDatabase(
      respondWithPendingChunks,
    );

    await expect(
      writeCompanyChunkContexts({
        documentId: "doc-1",
        chunkIds: [],
        database,
      }),
    ).resolves.toEqual({ writtenCount: 0, skippedCount: 0 });
    expect(queries()).toHaveLength(0);
    expect(createStructuredCompletionMock).not.toHaveBeenCalled();
  });

  test("throws when the document is gone", async () => {
    const { database } = createRecordingDatabase(() => []);

    await expect(
      writeCompanyChunkContexts({
        documentId: "doc-1",
        chunkIds: CHUNK_IDS,
        database,
      }),
    ).rejects.toBeInstanceOf(CompanyDocumentNotFoundError);
  });

  test("writes the returned lines in one statement and leaves blank or missing ones pending", async () => {
    createStructuredCompletionMock.mockResolvedValue({
      data: {
        lines: [
          { ordinal: 0, line: "Covers who is paged first." },
          { ordinal: 1, line: "   " },
        ],
      },
    });
    const { database, queries } = createRecordingDatabase(
      respondWithPendingChunks,
    );

    await expect(
      writeCompanyChunkContexts({
        documentId: "doc-1",
        chunkIds: CHUNK_IDS,
        database,
      }),
    ).resolves.toEqual({ writtenCount: 1, skippedCount: 2 });
    expect(countExecutes(queries())).toBe(1);
    expect(createStructuredCompletionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        stage: LlmCallStage.CompanyChunkContext,
        provider: OPENROUTER_FREE_PROVIDER_PREFERENCES,
      }),
    );
  });

  test.each([
    ["a schema failure", new StructuredCompletionError()],
    ["a truncated completion", new StructuredCompletionTruncatedError()],
  ])("skips the whole batch on %s without writing", async (_label, error) => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    createStructuredCompletionMock.mockRejectedValue(error);
    const { database, queries } = createRecordingDatabase(
      respondWithPendingChunks,
    );

    await expect(
      writeCompanyChunkContexts({
        documentId: "doc-1",
        chunkIds: CHUNK_IDS,
        database,
      }),
    ).resolves.toEqual({ writtenCount: 0, skippedCount: 3 });
    expect(countExecutes(queries())).toBe(0);
  });

  test("rethrows a timeout so the step retries", async () => {
    createStructuredCompletionMock.mockRejectedValue(
      new StructuredCompletionTimeoutError(),
    );
    const { database } = createRecordingDatabase(respondWithPendingChunks);

    await expect(
      writeCompanyChunkContexts({
        documentId: "doc-1",
        chunkIds: CHUNK_IDS,
        database,
      }),
    ).rejects.toBeInstanceOf(StructuredCompletionTimeoutError);
  });
});
