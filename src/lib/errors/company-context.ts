import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** The declared type, extension or bytes are not a format the normalizer reads. */
export class CompanyDocumentFormatError extends AppError {
  constructor(
    message = "Upload a PDF, Word, Markdown, text or HTML document",
  ) {
    super("COMPANY_DOCUMENT_FORMAT_UNSUPPORTED", message);
  }
}

/** The declared or stored size is over the per-document ceiling. */
export class CompanyDocumentTooLargeError extends AppError {
  constructor(message = "This document is too large") {
    super("COMPANY_DOCUMENT_TOO_LARGE", message);
  }
}

/** The workspace already holds as many documents as it may. */
export class CompanyDocumentLimitError extends AppError {
  constructor(message = "This workspace has reached its document limit") {
    super("COMPANY_DOCUMENT_LIMIT_REACHED", message);
  }
}

/** The stored object's size disagrees with the size the browser declared. */
export class CompanyDocumentUploadIncompleteError extends AppError {
  constructor(message = "The document upload did not complete") {
    super("COMPANY_DOCUMENT_UPLOAD_INCOMPLETE", message);
  }
}

/** The workspace has started more uploads than the window allows. */
export class CompanyDocumentUploadRateLimitError extends AppError {
  constructor(message = "Too many document uploads; try again later") {
    super("COMPANY_DOCUMENT_UPLOAD_RATE_LIMITED", message);
  }
}

/** Neither the text layer nor transcription produced usable markdown. */
export class CompanyDocumentUnreadableError extends AppError {
  constructor(message = "Could not read any text from this document") {
    super("COMPANY_DOCUMENT_UNREADABLE", message);
  }
}

/** No such document in this workspace, or it left the status the caller expected. */
export class CompanyDocumentNotFoundError extends AppError {
  constructor(message = "Document not found") {
    super("COMPANY_DOCUMENT_NOT_FOUND", message);
  }
}

/** No such source in this workspace. */
export class CompanySourceNotFoundError extends AppError {
  constructor(message = "Source not found") {
    super("COMPANY_SOURCE_NOT_FOUND", message);
  }
}
