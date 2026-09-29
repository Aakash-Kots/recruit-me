import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

// The message never names the resolved address, so it can't be used to map a network.
/** The URL is not something a server may fetch: bad scheme or port, credentials, or a non-public address. */
export class PublicUrlBlockedError extends AppError {
  constructor(message = "This address can't be read: it isn't a public website") {
    super("PUBLIC_URL_BLOCKED", message);
  }
}

/** The response redirected more times than the caller allows. */
export class PublicFetchRedirectLimitError extends AppError {
  constructor(message = "This page redirects too many times") {
    super("PUBLIC_FETCH_REDIRECT_LIMIT", message);
  }
}

/** The response body is larger than the caller allows. */
export class PublicFetchTooLargeError extends AppError {
  constructor(message = "This page is too large to read") {
    super("PUBLIC_FETCH_TOO_LARGE", message);
  }
}

/** The response is a content type the caller does not read. */
export class PublicFetchContentTypeError extends AppError {
  constructor(message = "This page isn't a format that can be read") {
    super("PUBLIC_FETCH_CONTENT_TYPE", message);
  }
}

/** The connection failed before any response: refused, reset, or a DNS lookup that errored. */
export class PublicFetchNetworkError extends AppError {
  constructor(message = "This site could not be reached") {
    super("PUBLIC_FETCH_NETWORK", message);
  }
}

/** The fetch, redirects included, ran past its time budget. */
export class PublicFetchTimeoutError extends AppError {
  constructor(message = "This page took too long to respond") {
    super("PUBLIC_FETCH_TIMEOUT", message);
  }
}

/** The final response was neither 2xx nor 304. */
export class PublicFetchHttpError extends AppError {
  readonly status: number;
  /** Parsed from Retry-After on a 429 or 503; null otherwise or when absent. */
  readonly retryAt: Date | null;

  constructor(status: number, retryAt: Date | null) {
    super("PUBLIC_FETCH_HTTP_ERROR", `This page answered with HTTP ${status}`);
    this.status = status;
    this.retryAt = retryAt;
  }
}
