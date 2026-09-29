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

/** The workspace already holds as many URL sources as it may. */
export class CompanySourceLimitReachedError extends AppError {
  constructor(message = "This workspace has reached its website limit") {
    super("COMPANY_SOURCE_LIMIT_REACHED", message);
  }
}

/** The same normalized URL and scope is already a source in this workspace. */
export class CompanySourceAlreadyExistsError extends AppError {
  constructor(message = "This website is already added") {
    super("COMPANY_SOURCE_ALREADY_EXISTS", message);
  }
}

/** A sync was asked of a source the engine does not pull, or one that is gone. */
export class CompanySourceNotSyncableError extends AppError {
  constructor(message = "This source does not sync") {
    super("COMPANY_SOURCE_NOT_SYNCABLE", message);
  }
}

/** A connector's credential was rejected; the source waits until the connection is repaired. */
export class CompanySourceReauthRequiredError extends AppError {
  constructor(message = "Reconnect this source to keep it in sync") {
    super("COMPANY_SOURCE_REAUTH_REQUIRED", message);
  }
}

/** The source as a whole cannot be read this run, e.g. its robots.txt is unreachable. */
export class CompanySourceUnavailableError extends AppError {
  constructor(message = "This source could not be reached; it will be tried again") {
    super("COMPANY_SOURCE_UNAVAILABLE", message);
  }
}

/** The source asked us to slow down; nothing is retried before retryAt. */
export class CompanySourceRateLimitedError extends AppError {
  readonly retryAt: Date;

  constructor(retryAt: Date, message = "This source asked us to slow down") {
    super("COMPANY_SOURCE_RATE_LIMITED", message);
    this.retryAt = retryAt;
  }
}

/** The site's robots.txt disallows our crawler from reading the seed URL. */
export class UrlSourceDisallowedByRobotsError extends AppError {
  constructor(
    message = "This site's robots.txt does not allow RecruitMeContextBot to read this page",
  ) {
    super("URL_SOURCE_DISALLOWED_BY_ROBOTS", message);
  }
}

/** An adapter returned more changes than one page may hold; a bug in the adapter. */
export class CompanySourceChangePageInvalidError extends AppError {
  constructor(message = "The source returned more changes than one page allows") {
    super("COMPANY_SOURCE_CHANGE_PAGE_INVALID", message);
  }
}
