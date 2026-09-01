// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Lifecycle of a resume from upload through structured parse. */
export enum ResumeParseStatus {
  Pending = "pending",
  Extracting = "extracting",
  Parsing = "parsing",
  Parsed = "parsed",
  Failed = "failed",
}

/** Which reader produced the text a resume was parsed from. */
export enum ResumeExtractionMethod {
  /** The document's own text layer, read by unpdf or mammoth. */
  Programmatic = "programmatic",
  /** The rendered document, read by a multimodal model. */
  Multimodal = "multimodal",
}

/** Document kinds the ingestion pipeline accepts, keyed by magic bytes. */
export enum ResumeFileFormat {
  Pdf = "pdf",
  Docx = "docx",
}
