import {
  CompanyDocumentFileFormat,
  CompanyDocumentStage,
  CompanyDocumentStatus,
  CompanyDocumentType,
} from "@/lib/enums/company-context";
import type { CompanyDocumentFormatFile } from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Largest company document accepted, in bytes. */
export const COMPANY_DOCUMENT_MAX_BYTES = 26_214_400;

/** The same ceiling in the units the rejection message quotes. */
export const COMPANY_DOCUMENT_MAX_MEGABYTES = COMPANY_DOCUMENT_MAX_BYTES / 1_048_576;

/** Documents one workspace may hold across every source. */
export const COMPANY_DOCUMENT_MAX_PER_ORGANIZATION = 500;

/** Files one drop or picker selection may add at once. */
export const COMPANY_DOCUMENT_MAX_FILES_PER_DROP = 20;

/** Uploads the browser runs at the same time within one drop. */
export const COMPANY_DOCUMENT_UPLOAD_PARALLELISM = 3;

// Keyed per workspace: documents belong to the org, not to whoever uploaded them.
/** Uploads one workspace may start per window. */
export const COMPANY_DOCUMENT_UPLOAD_RATE_LIMIT = 100;

/** Window the upload rate limit is measured over, in seconds. */
export const COMPANY_DOCUMENT_UPLOAD_RATE_LIMIT_WINDOW_SECONDS = 3_600;

/** Bytes read from the head of a document to identify its format. */
export const COMPANY_DOCUMENT_SIGNATURE_SAMPLE_BYTES = 4_096;

/** Normalized markdown is truncated here, bounding what one document costs downstream. */
export const COMPANY_DOCUMENT_MARKDOWN_MAX_CHARACTERS = 1_000_000;

/** Scanned PDFs above this go unread rather than into a paid multimodal call. */
export const COMPANY_DOCUMENT_TRANSCRIPTION_MAX_BYTES = 10_485_760;

/** Attempts an ingest run makes before it fails. */
export const COMPANY_DOCUMENT_INGEST_RETRIES = 3;

/** Ingest runs one workspace may have executing at once. */
export const COMPANY_DOCUMENT_INGEST_ORG_CONCURRENCY = 2;

/** Ingest runs executing in parallel across all workspaces. */
export const COMPANY_DOCUMENT_INGEST_CONCURRENCY_LIMIT = 10;

/** Packing target for one chunk; small enough that a hit reads as a citation. */
export const COMPANY_CHUNK_TARGET_CHARACTERS = 2_400;

/** Hard ceiling for one chunk; a larger section splits on block boundaries. */
export const COMPANY_CHUNK_MAX_CHARACTERS = 4_000;

/** Chunks situated per LLM call; the document outline is sent once per call. */
export const COMPANY_CHUNK_CONTEXT_BATCH_SIZE = 16;

/** Longest chunk body shown to the situating call, to bound its input. */
export const COMPANY_CHUNK_CONTEXT_CLIP_CHARACTERS = 1_500;

/** Bump to re-situate every chunk when the situating prompt changes. */
export const COMPANY_CHUNK_CONTEXT_PROMPT_VERSION = 1;

/** Separator between the document title and each heading in a chunk breadcrumb. */
export const COMPANY_CHUNK_BREADCRUMB_SEPARATOR = " › ";

/** Attempts an index run makes before it fails. */
export const COMPANY_CONTEXT_INDEX_RETRIES = 3;

/** Index runs executing in parallel across all workspaces. */
export const COMPANY_CONTEXT_INDEX_CONCURRENCY_LIMIT = 5;

/** Hits company search returns when the caller names no limit. */
export const COMPANY_CONTEXT_SEARCH_DEFAULT_LIMIT = 8;

/** Most hits a company search caller may ask for. */
export const COMPANY_CONTEXT_SEARCH_MAX_LIMIT = 20;

/** Longest company search query accepted. */
export const COMPANY_CONTEXT_SEARCH_QUERY_MAX_CHARS = 500;

/** Candidates each retrieval list returns before fusion. */
export const COMPANY_CONTEXT_SEARCH_CANDIDATE_LIMIT = 60;

/** Fused chunks sent to the reranker. */
export const COMPANY_CONTEXT_RERANK_CANDIDATE_LIMIT = 30;

/** Prefix of the evidence key a company chunk is cited by. */
export const COMPANY_CHUNK_CITATION_KEY_PREFIX = "K:";

/** How often the sources editor refreshes while a document is still processing. */
export const COMPANY_CONTEXT_STATUS_POLL_MS = 3_000;

// Long enough for the sheets to fan in and one document to be read on screen,
// so even an instant ingest reads as processing.
/** The shortest time the processing scene holds before it gives way to the library. */
export const COMPANY_CONTEXT_SCENE_MIN_MS = 2_800;

/** How long the processing scene keeps one live document on top of its stack. */
export const COMPANY_CONTEXT_SCENE_FOCUS_MS = 1_800;

/** Paper sheets the processing scene stacks before collapsing the rest into "+N". */
export const COMPANY_CONTEXT_SCENE_MAX_SHEETS = 4;

/** Rows the processing scene's shelf shows before collapsing the rest into "+N more". */
export const COMPANY_CONTEXT_SCENE_MAX_SHELF_ROWS = 5;

// Bounds a reload's resume, so an upload abandoned mid-PUT can't hold the scene open for good.
/** How recent the newest still-ingesting document must be for a reload to resume the scene. */
export const COMPANY_CONTEXT_SCENE_RESUME_WINDOW_MS = 600_000;

/** Storage key prefix every company document lives under. */
export const COMPANY_CONTEXT_STORAGE_PREFIX = "company-context";

/** Shown when a browser upload fails in a way the server could not describe. */
export const COMPANY_DOCUMENT_UPLOAD_INTERRUPTED_MESSAGE =
  "The upload did not finish. Try again.";

// The storage key's extension comes from these maps, never from the uploaded
// filename, so a crafted name cannot steer where bytes land.
/** The only content types an upload may declare, and the format each one is parsed as. */
export const COMPANY_DOCUMENT_CONTENT_TYPE_FORMATS: Readonly<
  Record<string, CompanyDocumentFileFormat>
> = {
  "application/pdf": CompanyDocumentFileFormat.Pdf,
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    CompanyDocumentFileFormat.Docx,
  "text/markdown": CompanyDocumentFileFormat.Markdown,
  "text/x-markdown": CompanyDocumentFileFormat.Markdown,
  "text/plain": CompanyDocumentFileFormat.Text,
  "text/html": CompanyDocumentFileFormat.Html,
};

/** Extension fallback, since browsers often report "" for .md files. */
export const COMPANY_DOCUMENT_EXTENSION_FORMATS: Readonly<
  Record<string, CompanyDocumentFileFormat>
> = {
  pdf: CompanyDocumentFileFormat.Pdf,
  docx: CompanyDocumentFileFormat.Docx,
  md: CompanyDocumentFileFormat.Markdown,
  markdown: CompanyDocumentFileFormat.Markdown,
  txt: CompanyDocumentFileFormat.Text,
  html: CompanyDocumentFileFormat.Html,
  htm: CompanyDocumentFileFormat.Html,
};

/** Content types a browser sends when it could not tell, so the extension decides. */
export const COMPANY_DOCUMENT_UNTYPED_CONTENT_TYPES: readonly string[] = [
  "",
  "application/octet-stream",
];

/** The key extension and canonical content type stored per format. */
export const COMPANY_DOCUMENT_FORMAT_FILES: Record<
  CompanyDocumentFileFormat,
  CompanyDocumentFormatFile
> = {
  [CompanyDocumentFileFormat.Pdf]: {
    extension: "pdf",
    contentType: "application/pdf",
  },
  [CompanyDocumentFileFormat.Docx]: {
    extension: "docx",
    contentType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
  [CompanyDocumentFileFormat.Markdown]: {
    extension: "md",
    contentType: "text/markdown",
  },
  [CompanyDocumentFileFormat.Text]: {
    extension: "txt",
    contentType: "text/plain",
  },
  [CompanyDocumentFileFormat.Html]: {
    extension: "html",
    contentType: "text/html",
  },
};

/** Extensions offered to the file picker; the real gate is the server-side format check. */
export const COMPANY_DOCUMENT_ACCEPTED_EXTENSIONS: readonly string[] = [
  ".pdf",
  ".docx",
  ".md",
  ".markdown",
  ".txt",
  ".html",
  ".htm",
];

/** Display copy for each document type. */
export const COMPANY_DOCUMENT_TYPE_LABELS: Record<CompanyDocumentType, string> =
  {
    [CompanyDocumentType.Handbook]: "Handbook",
    [CompanyDocumentType.Prd]: "PRD",
    [CompanyDocumentType.Roadmap]: "Roadmap",
    [CompanyDocumentType.EngineeringStandards]: "Engineering standards",
    [CompanyDocumentType.Issue]: "Issue",
    [CompanyDocumentType.Page]: "Page",
    [CompanyDocumentType.Blog]: "Blog post",
    [CompanyDocumentType.RepoDoc]: "Repository doc",
    [CompanyDocumentType.Other]: "Other",
  };

/** Statuses a document is still being ingested in, as the editor sees them. */
export const COMPANY_DOCUMENT_LIVE_STATUSES: readonly CompanyDocumentStatus[] = [
  CompanyDocumentStatus.Pending,
  CompanyDocumentStatus.Processing,
];

/** Statuses the ingest run owns; its failure handler may fail only these. */
export const COMPANY_DOCUMENT_INGESTING_STATUSES: readonly CompanyDocumentStatus[] =
  [CompanyDocumentStatus.Pending, CompanyDocumentStatus.Processing];

// Indexing is included so a re-ingest never waits on a slow index run: the index
// run's version guard makes its late writes harmless.
/** Statuses an ingest run may start from; everything past pending allows a re-ingest. */
export const COMPANY_DOCUMENT_INGESTABLE_STATUSES: readonly CompanyDocumentStatus[] =
  [
    CompanyDocumentStatus.Pending,
    CompanyDocumentStatus.Parsed,
    CompanyDocumentStatus.Failed,
    CompanyDocumentStatus.Indexing,
    CompanyDocumentStatus.Indexed,
  ];

/** Statuses an index run may start from; a failed index is retried by the next one. */
export const COMPANY_DOCUMENT_INDEXABLE_STATUSES: readonly CompanyDocumentStatus[] =
  [
    CompanyDocumentStatus.Parsed,
    CompanyDocumentStatus.Indexed,
    CompanyDocumentStatus.Failed,
  ];

/** Statuses the index run owns; its failure handler may fail only these. */
export const COMPANY_DOCUMENT_INDEXING_STATUSES: readonly CompanyDocumentStatus[] =
  [CompanyDocumentStatus.Parsed, CompanyDocumentStatus.Indexing];

// Pending is left out: a row whose upload the browser abandoned would otherwise
// tick the checklist.
/** A document in one of these counts as company context for the Overview checklist. */
export const COMPANY_CONTEXT_SETUP_DONE_STATUSES: readonly CompanyDocumentStatus[] =
  [
    CompanyDocumentStatus.Processing,
    CompanyDocumentStatus.Parsed,
    CompanyDocumentStatus.Indexing,
    CompanyDocumentStatus.Indexed,
  ];

/** Ingest errors are truncated before storage, since they can quote document contents. */
export const COMPANY_DOCUMENT_INGEST_ERROR_LIMIT = 300;

/** The editor stage each server ingest status shows as. */
export const COMPANY_DOCUMENT_STATUS_STAGES: Record<
  CompanyDocumentStatus,
  CompanyDocumentStage
> = {
  [CompanyDocumentStatus.Pending]: CompanyDocumentStage.Queued,
  [CompanyDocumentStatus.Processing]: CompanyDocumentStage.Reading,
  [CompanyDocumentStatus.Parsed]: CompanyDocumentStage.Indexing,
  [CompanyDocumentStatus.Failed]: CompanyDocumentStage.Unreadable,
  [CompanyDocumentStatus.Indexing]: CompanyDocumentStage.Indexing,
  [CompanyDocumentStatus.Indexed]: CompanyDocumentStage.Ready,
};

/** Display copy for each editor stage. */
export const COMPANY_DOCUMENT_STAGE_LABELS: Record<CompanyDocumentStage, string> =
  {
    [CompanyDocumentStage.Uploading]: "Uploading",
    [CompanyDocumentStage.Queued]: "Queued",
    [CompanyDocumentStage.Reading]: "Reading",
    [CompanyDocumentStage.Indexing]: "Indexing",
    [CompanyDocumentStage.Ready]: "Ready",
    [CompanyDocumentStage.Unreadable]: "Couldn't read",
    [CompanyDocumentStage.NotUploaded]: "Not uploaded",
  };

/** Stages with work still in flight, shown with a scan shimmer. */
export const COMPANY_DOCUMENT_LIVE_STAGES: readonly CompanyDocumentStage[] = [
  CompanyDocumentStage.Uploading,
  CompanyDocumentStage.Queued,
  CompanyDocumentStage.Reading,
];

/** Stages the server is working through, so the editor polls while any row is in one. */
export const COMPANY_DOCUMENT_POLLED_STAGES: readonly CompanyDocumentStage[] = [
  CompanyDocumentStage.Queued,
  CompanyDocumentStage.Reading,
  CompanyDocumentStage.Indexing,
];

// Indexing counts as settled: the scene is about reading, and indexing a large
// document on a slow model can take minutes the viewer need not watch.
/** Stages the processing scene may end on. */
export const COMPANY_DOCUMENT_SETTLED_STAGES: readonly CompanyDocumentStage[] = [
  CompanyDocumentStage.Indexing,
  CompanyDocumentStage.Ready,
  CompanyDocumentStage.Unreadable,
  CompanyDocumentStage.NotUploaded,
];

/** Stages whose text has been read, which the processing scene counts as ready. */
export const COMPANY_DOCUMENT_READ_STAGES: readonly CompanyDocumentStage[] = [
  CompanyDocumentStage.Indexing,
  CompanyDocumentStage.Ready,
];

/** Stages that count as a failure in the processing scene's tally. */
export const COMPANY_DOCUMENT_FAILED_STAGES: readonly CompanyDocumentStage[] = [
  CompanyDocumentStage.Unreadable,
  CompanyDocumentStage.NotUploaded,
];

/** The formats and limits line every upload surface repeats under its call to action. */
export const COMPANY_DOCUMENT_LIMITS_LABEL = `PDF, Word, Markdown, text or HTML · up to ${COMPANY_DOCUMENT_MAX_MEGABYTES} MB each · ${COMPANY_DOCUMENT_MAX_FILES_PER_DROP} at a time`;
