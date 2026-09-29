import type {
  CompanyContextSceneBeat,
  CompanyDocumentFileFormat,
  CompanyDocumentItemOrigin,
  CompanyDocumentStage,
  CompanyDocumentStatus,
  CompanyDocumentUploadPhase,
  CompanyDocumentType,
  CompanySourceKind,
  CompanySourceStatus,
  SourceDocumentFormat,
  SourceSyncMode,
} from "@/lib/enums/company-context";
import type { CompanySourceConfig, SourceSyncCursor } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A source row as adapters and the sync engine read it. */
export type CompanySourceRecord = {
  id: string;
  organizationId: string;
  kind: CompanySourceKind;
  config: CompanySourceConfig;
  syncCursor: SourceSyncCursor | null;
  status: CompanySourceStatus;
};

/** What a pull adapter needs to list one page of changes. */
export type ListSourceChangesInput = {
  source: CompanySourceRecord;
  cursor: SourceSyncCursor | null;
  /** Resolved inside the activity; a decrypted token never crosses a step boundary. */
  getAccessToken: (() => Promise<string>) | null;
};

/** What a pull adapter needs to fetch one document. */
export type FetchSourceDocumentInput = {
  source: CompanySourceRecord;
  externalId: string;
  getAccessToken: (() => Promise<string>) | null;
};

/** A changed document named by a pull adapter, before it is fetched. */
export type SourceDocumentRef = {
  externalId: string;
  sourceUpdatedAt: Date;
  title?: string;
  uri?: string;
};

/** One bounded page of changes from a pull source. */
export type SourceChangePage = {
  upserts: SourceDocumentRef[];
  /** External ids removed at the source. */
  deletions: string[];
  nextCursor: SourceSyncCursor | null;
  hasMore: boolean;
};

/** Everything about a fetched document except its content. */
export type SourceDocumentMeta = {
  externalId: string;
  title: string;
  /** Deep link used by citations. */
  uri: string | null;
  sourceUpdatedAt: Date;
  documentType: CompanyDocumentType;
  /** False for high-volume sources that should be searchable but not fact-extracted. */
  extractFacts: boolean;
};

/** A document as a source hands it over: markdown already, or a file to parse. */
export type FetchedSourceDocument =
  | ({
      format: SourceDocumentFormat.Markdown;
      markdown: string;
    } & SourceDocumentMeta)
  | ({
      format: SourceDocumentFormat.File;
      bytes: Uint8Array;
      mimeType: string;
    } & SourceDocumentMeta);

/** How a source kind produces documents; push sources are created by an action. */
export type CompanySourceAdapter =
  | { mode: SourceSyncMode.Push }
  | {
      mode: SourceSyncMode.Pull;
      listChanges(input: ListSourceChangesInput): Promise<SourceChangePage>;
      fetchDocument(
        input: FetchSourceDocumentInput,
      ): Promise<FetchedSourceDocument>;
    };

/** One company document as the sources editor lists it; never carries its markdown. */
export type CompanyDocumentSummary = {
  id: string;
  title: string;
  originalFilename: string | null;
  status: CompanyDocumentStatus;
  documentType: CompanyDocumentType;
  byteSize: number | null;
  version: number;
  isTruncated: boolean;
  createdAt: Date;
  parsedAt: Date | null;
  /** Chunks cut under the current embedding version; zero until indexing writes them. */
  chunkCount: number;
};

/** One source and its documents, newest first, as the sources editor lists it. */
export type CompanySourceSummary = {
  id: string;
  kind: CompanySourceKind;
  status: CompanySourceStatus;
  documents: CompanyDocumentSummary[];
};

/** What the browser needs to put a company document into storage itself. */
export type CompanyDocumentUploadTicket = {
  documentId: string;
  uploadUrl: string;
};

/** The storage extension and canonical content type of one file format. */
export type CompanyDocumentFormatFile = {
  extension: string;
  contentType: string;
};

/** A resolved upload format plus the canonical file facts stored for it. */
export type ResolvedCompanyDocumentFormat = {
  format: CompanyDocumentFileFormat;
} & CompanyDocumentFormatFile;

/** A document's content after normalization to clean markdown. */
export type NormalizedMarkdown = {
  markdown: string;
  isTruncated: boolean;
  characterCount: number;
};

/** Whether new markdown changes a document, and the version it becomes. */
export type DocumentRevision =
  | { isChanged: false; version: number }
  | { isChanged: true; version: number };

/** What one ingest run did to a document, and all the next stage needs to act on it. */
export type CompanyDocumentIngestOutcome = {
  isChanged: boolean;
  version: number;
  characterCount: number;
};

/** What the browser knows about one dropped file before the server does. */
export type CompanyDocumentUploadFile = {
  /** The row's stable key for as long as this browser session tracks it. */
  tempId: string;
  filename: string;
  byteSize: number;
  format: CompanyDocumentFileFormat | null;
};

/** One file from a browser drop, before and after its row exists on the server. */
export type CompanyDocumentPendingUpload =
  | ({
      phase: CompanyDocumentUploadPhase.Uploading;
      /** Set once the ticket names the row the server created. */
      documentId: string | null;
    } & CompanyDocumentUploadFile)
  | ({
      phase: CompanyDocumentUploadPhase.Failed;
      documentId: string | null;
      errorMessage: string;
    } & CompanyDocumentUploadFile)
  | ({
      phase:
        | CompanyDocumentUploadPhase.Confirmed
        | CompanyDocumentUploadPhase.Listed;
      documentId: string;
    } & CompanyDocumentUploadFile);

/** One row the editor shows, whichever side of the upload it currently lives on. */
export type CompanyDocumentItem = CompanyDocumentBrowserItem | CompanyDocumentServerItem;

/** A file the server holds no listed row for yet: uploading, refused, or awaiting its row. */
export type CompanyDocumentBrowserItem = {
  origin: CompanyDocumentItemOrigin.Browser;
  key: string;
  stage: CompanyDocumentStage;
  filename: string;
  byteSize: number;
  format: CompanyDocumentFileFormat | null;
  errorMessage: string | null;
};

/** A document the server lists, with the format its filename suggests. */
export type CompanyDocumentServerItem = {
  origin: CompanyDocumentItemOrigin.Server;
  key: string;
  stage: CompanyDocumentStage;
  document: CompanyDocumentSummary;
  format: CompanyDocumentFileFormat | null;
};

/** The rows the processing scene is following, and whether its minimum hold has passed. */
export type CompanyContextSceneBatch = {
  batchId: string;
  itemKeys: readonly string[];
  isHoldElapsed: boolean;
};

/** What the processing scene shows: its tallies, the beat it narrates and the row in focus. */
export type CompanyContextSceneProgress = {
  totalCount: number;
  readyCount: number;
  failedCount: number;
  settledCount: number;
  beat: CompanyContextSceneBeat;
  statusLabel: string;
  focusItem: CompanyDocumentItem | null;
};

/** Whether a picked file may be uploaded, checked in the browser before it costs a ticket. */
export type CompanyDocumentFilePrecheck =
  | { isAccepted: true; canonicalContentType: string }
  | { isAccepted: false; errorMessage: string };

/** One chunk cut from a document, before any prefix is written. */
export type MarkdownChunk = {
  ordinal: number;
  headingPath: string[];
  content: string;
};

/** One cited passage returned by company search. */
export type CompanyContextHit = {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  documentUri: string | null;
  documentType: CompanyDocumentType;
  headingPath: string[];
  contextPrefix: string;
  content: string;
  fusedScore: number;
  rerankScore: number | null;
};

/** Company search output; rerank is best-effort. */
export type CompanyContextSearchResult = {
  hits: CompanyContextHit[];
  isRerankApplied: boolean;
};

/** What one chunk rebuild wrote, reused and removed, per the index workflow's step output. */
export type CompanyChunkRebuildCounts = {
  chunkCount: number;
  /** Chunks whose situating line was carried over by fingerprint instead of re-bought. */
  reusedContextCount: number;
  prunedCount: number;
};

/** How many chunks in one batch got a situating line, and how many are still pending. */
export type CompanyChunkContextCounts = {
  writtenCount: number;
  skippedCount: number;
};
