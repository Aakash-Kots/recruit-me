// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One guarded fetch of a user-supplied URL. */
export type FetchPublicUrlInput = {
  url: URL;
  /** Sent on every request and every redirect hop. */
  userAgent: string;
  /** Extra headers, e.g. conditional-GET validators. */
  headers?: Record<string, string>;
  /** Lower-cased media types the caller reads; anything else is refused. */
  acceptContentTypes: readonly string[];
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
};

/** A guarded fetch's final response, with its body already read under the byte cap. */
export type PublicFetchResponse = {
  /** 2xx or 304. */
  status: number;
  finalUrl: URL;
  headers: Headers;
  /** Lower-cased media type with no parameters. */
  contentType: string | null;
  charset: string | null;
  /** Null on 304. */
  body: Uint8Array | null;
};
