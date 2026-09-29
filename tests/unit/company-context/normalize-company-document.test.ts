import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  CompanyDocumentStatus,
  CompanyDocumentType,
  CompanySourceKind,
  CompanySourceStatus,
  SourceDocumentFormat,
} from "@/lib/enums/company-context";
import { normalizeCompanyDocument } from "@/server/services/company-context/normalize-company-document";
import {
  createRecordingDatabase,
  type RecordedQuery,
  RecordedOperation,
} from "../_recording-database";

const { fetchDocumentMock, downloadObjectMock, normalizeSourceDocumentMock } = vi.hoisted(() => ({
  fetchDocumentMock: vi.fn(),
  downloadObjectMock: vi.fn(),
  normalizeSourceDocumentMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/storage", () => ({ downloadObject: downloadObjectMock }));
vi.mock("@/server/services/company-context/normalize-source-document", () => ({
  normalizeSourceDocument: normalizeSourceDocumentMock,
}));
vi.mock("@/server/services/company-context/sources/company-source-adapters", () => ({
  COMPANY_SOURCE_ADAPTERS: {
    upload: { mode: "push" },
    url: { mode: "pull", fetchDocument: fetchDocumentMock },
  },
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DOCUMENT_ID = "doc_1";
const LISTED_AT = new Date("2026-09-01T00:00:00.000Z");
const FETCHED_AT = new Date("2026-09-20T00:00:00.000Z");
const PAGE_URL = "https://acme.com/engineering";

const STORED_DOCUMENT = {
  title: "handbook",
  uri: null,
  originalFilename: "handbook.md",
  contentType: "text/markdown",
  storageKey: "org_1/doc_1",
  contentHash: null,
  version: 0,
  externalId: "upload_1",
  documentType: CompanyDocumentType.Handbook,
  extractFacts: true,
  sourceUpdatedAt: LISTED_AT,
};

const UPLOAD_SOURCE = {
  id: "src_upload",
  organizationId: "org_1",
  kind: CompanySourceKind.Upload,
  config: { kind: CompanySourceKind.Upload },
  syncCursor: null,
  status: CompanySourceStatus.Idle,
};

const URL_SOURCE = { ...UPLOAD_SOURCE, id: "src_url", kind: CompanySourceKind.Url };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function createNormalizeDatabase(row: unknown) {
  return createRecordingDatabase((query) =>
    query.operation === RecordedOperation.Select ? [row] : [{ id: DOCUMENT_ID }],
  );
}

function findDocumentUpdate(queries: RecordedQuery[]): RecordedQuery | undefined {
  return queries.find((query) => query.operation === RecordedOperation.Update);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("normalizeCompanyDocument", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    normalizeSourceDocumentMock.mockResolvedValue({
      markdown: "# Engineering",
      isTruncated: false,
      characterCount: 13,
    });
  });

  test("writes a pulled document's fetched title, uri and date back", async () => {
    fetchDocumentMock.mockResolvedValue({
      format: SourceDocumentFormat.File,
      bytes: new Uint8Array(),
      mimeType: "text/html",
      externalId: PAGE_URL,
      title: "Engineering at Acme",
      uri: PAGE_URL,
      sourceUpdatedAt: FETCHED_AT,
      documentType: CompanyDocumentType.Blog,
      extractFacts: true,
    });
    const { database, queries } = createNormalizeDatabase({
      document: { ...STORED_DOCUMENT, externalId: PAGE_URL, storageKey: null },
      source: URL_SOURCE,
    });

    await normalizeCompanyDocument({ documentId: DOCUMENT_ID, database });

    expect(downloadObjectMock).not.toHaveBeenCalled();
    expect(findDocumentUpdate(queries())?.set).toMatchObject({
      title: "Engineering at Acme",
      uri: PAGE_URL,
      sourceUpdatedAt: FETCHED_AT,
      documentType: CompanyDocumentType.Blog,
      status: CompanyDocumentStatus.Parsed,
    });
  });

  test("leaves an uploaded document's own fields alone", async () => {
    downloadObjectMock.mockResolvedValue(new Uint8Array());
    const { database, queries } = createNormalizeDatabase({
      document: STORED_DOCUMENT,
      source: UPLOAD_SOURCE,
    });

    await normalizeCompanyDocument({ documentId: DOCUMENT_ID, database });

    expect(fetchDocumentMock).not.toHaveBeenCalled();
    expect(normalizeSourceDocumentMock).toHaveBeenCalledWith({
      document: expect.objectContaining({ title: "handbook.md" }),
    });
    const set = findDocumentUpdate(queries())?.set;
    expect(set).toMatchObject({ status: CompanyDocumentStatus.Parsed });
    expect(set).not.toHaveProperty("title");
    expect(set).not.toHaveProperty("sourceUpdatedAt");
  });
});
