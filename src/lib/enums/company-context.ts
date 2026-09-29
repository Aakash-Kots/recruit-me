// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `company_source_kind` pgEnum in schema.ts.
/** Where a workspace's company documents come from; each kind has one adapter. */
export enum CompanySourceKind {
  Upload = "upload",
}

// Mirrors the `company_source_status` pgEnum in schema.ts. Push sources stay idle.
/** Where a source's sync lifecycle stands. */
export enum CompanySourceStatus {
  Idle = "idle",
}

// Mirrors the `company_document_status` pgEnum in schema.ts. Values are only
// ever appended, never renamed or reordered.
/** Where one company document is in the ingest pipeline. */
export enum CompanyDocumentStatus {
  Pending = "pending",
  Processing = "processing",
  Parsed = "parsed",
  Failed = "failed",
  Indexing = "indexing",
  Indexed = "indexed",
}

// Mirrors the `company_document_type` pgEnum in schema.ts.
/** What kind of company knowledge a document holds. */
export enum CompanyDocumentType {
  Handbook = "handbook",
  Prd = "prd",
  Roadmap = "roadmap",
  EngineeringStandards = "engineering_standards",
  Issue = "issue",
  Page = "page",
  Blog = "blog",
  RepoDoc = "repo_doc",
  Other = "other",
}

/** Whether a source's documents are created by an action or pulled by the sync engine. */
export enum SourceSyncMode {
  Push = "push",
  Pull = "pull",
}

/** The shape a fetched document arrives in before normalization. */
export enum SourceDocumentFormat {
  Markdown = "markdown",
  File = "file",
}

// TS-only: derived from the declared content type or extension, never stored.
/** The file formats an uploaded company document may be parsed as. */
export enum CompanyDocumentFileFormat {
  Pdf = "pdf",
  Docx = "docx",
  Markdown = "markdown",
  Text = "text",
  Html = "html",
}

// TS-only: a browser-side placeholder's state before its row exists in props.
/** Where one file in a browser upload batch has got to. */
export enum CompanyDocumentUploadPhase {
  Uploading = "uploading",
  Confirmed = "confirmed",
  /** Confirmed, and its row has since appeared in the server props. */
  Listed = "listed",
  Failed = "failed",
}

// TS-only: merges a browser upload's phase with the server's ingest status.
/** Where one document the editor shows has got to, from first byte to ready. */
export enum CompanyDocumentStage {
  Uploading = "uploading",
  Queued = "queued",
  Reading = "reading",
  /** Read, and now being split and embedded; the processing scene may already end. */
  Indexing = "indexing",
  Ready = "ready",
  Unreadable = "unreadable",
  NotUploaded = "not_uploaded",
}

// TS-only.
/** Whether an editor row is still a browser placeholder or a server document. */
export enum CompanyDocumentItemOrigin {
  Browser = "browser",
  Server = "server",
}

// TS-only: derived from the documents and the scene batch on every render.
/** Which face the company context editor shows. */
export enum CompanyContextView {
  Empty = "empty",
  Scene = "scene",
  Library = "library",
}

// TS-only.
/** The stage the processing scene narrates. */
export enum CompanyContextSceneBeat {
  Uploading = "uploading",
  Queued = "queued",
  Reading = "reading",
  Done = "done",
}

// TS-only.
/** The two sizes of company document drop area. */
export enum CompanyDocumentDropzoneVariant {
  Hero = "hero",
  Compact = "compact",
}

// TS-only.
/** Where the company context editor is mounted. */
export enum CompanyContextEditorPlacement {
  Settings = "settings",
  Onboarding = "onboarding",
}

// TS-only.
/** Which step of indexing a company chunk is still waiting on. */
export enum CompanyChunkPending {
  /** The situating line was never written, or its call failed. */
  Context = "context",
  Embedding = "embedding",
}
