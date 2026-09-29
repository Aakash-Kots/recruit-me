import {
  PUBLIC_FETCH_DEFAULT_MAX_BYTES,
  PUBLIC_FETCH_DEFAULT_TIMEOUT_MS,
  PUBLIC_FETCH_MAX_REDIRECTS,
  PUBLIC_FETCH_RETRY_AFTER_STATUSES,
} from "@/lib/constants/public-fetch";
import { AppError } from "@/lib/errors/common";
import {
  PublicFetchContentTypeError,
  PublicFetchHttpError,
  PublicFetchNetworkError,
  PublicFetchRedirectLimitError,
  PublicFetchTimeoutError,
  PublicFetchTooLargeError,
} from "@/lib/errors/public-fetch";
import type { FetchPublicUrlInput, PublicFetchResponse } from "@/lib/types/public-fetch";
import { assertPublicUrl } from "@/server/lib/network/assert-public-url";

// Validate-then-connect: every hop's hostname is resolved and checked, then Bun's
// fetch resolves it again to connect. A TTL-0 record that flips between the two
// lookups (DNS rebinding) can still reach a private address. Bun's node:https does
// call a custom lookup, which would pin the socket, but only with { all: true } and
// an array result it isn't documented to keep; an egress proxy is the real fix.

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FetchHopInput = {
  url: URL;
  requestHeaders: Record<string, string>;
  acceptContentTypes: readonly string[];
  maxBytes: number;
  maxRedirects: number;
  hopCount: number;
  signal: AbortSignal;
};

type ParsedContentType = {
  mediaType: string | null;
  charset: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const REDIRECT_STATUSES = [301, 302, 303, 307, 308];
const NOT_MODIFIED_STATUS = 304;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function parseContentType(header: string | null): ParsedContentType {
  if (header === null) return { mediaType: null, charset: null };
  const [mediaType = "", ...parameters] = header.split(";");
  const charsetParameter = parameters
    .map((parameter) => parameter.trim())
    .find((parameter) => parameter.toLowerCase().startsWith("charset="));
  return {
    mediaType: mediaType.trim().toLowerCase() || null,
    charset:
      charsetParameter?.slice("charset=".length).replace(/"/g, "").trim().toLowerCase() || null,
  };
}

function parseRetryAfter(header: string | null): Date | null {
  if (header === null) return null;
  const seconds = Number(header.trim());
  if (Number.isFinite(seconds) && seconds >= 0) return new Date(Date.now() + seconds * 1_000);
  const retryAtMs = Date.parse(header);
  return Number.isNaN(retryAtMs) ? null : new Date(retryAtMs);
}

// Bun decompresses transparently, so the count is decoded bytes: a gzip bomb
// stops at the cap instead of filling memory.
async function readBodyWithinLimit(response: Response, maxBytes: number): Promise<Uint8Array> {
  if (response.body === null) return new Uint8Array(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let byteCount = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    byteCount += value.byteLength;
    if (byteCount > maxBytes) {
      await reader.cancel();
      throw new PublicFetchTooLargeError();
    }
    chunks.push(value);
  }
  const body = new Uint8Array(byteCount);
  chunks.reduce((offset, chunk) => {
    body.set(chunk, offset);
    return offset + chunk.byteLength;
  }, 0);
  return body;
}

async function fetchHop(input: FetchHopInput): Promise<PublicFetchResponse> {
  await assertPublicUrl(input.url);
  const response = await fetch(input.url, {
    redirect: "manual",
    headers: input.requestHeaders,
    signal: input.signal,
  });

  if (REDIRECT_STATUSES.includes(response.status)) {
    await response.body?.cancel();
    const location = response.headers.get("location");
    if (location === null || !URL.canParse(location, input.url)) {
      throw new PublicFetchHttpError(response.status, null);
    }
    if (input.hopCount >= input.maxRedirects) throw new PublicFetchRedirectLimitError();
    return fetchHop({
      ...input,
      url: new URL(location, input.url),
      hopCount: input.hopCount + 1,
    });
  }

  const { mediaType, charset } = parseContentType(response.headers.get("content-type"));
  if (response.status === NOT_MODIFIED_STATUS) {
    await response.body?.cancel();
    return {
      status: response.status,
      finalUrl: input.url,
      headers: response.headers,
      contentType: mediaType,
      charset,
      body: null,
    };
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new PublicFetchHttpError(
      response.status,
      PUBLIC_FETCH_RETRY_AFTER_STATUSES.includes(response.status)
        ? parseRetryAfter(response.headers.get("retry-after"))
        : null,
    );
  }
  if (mediaType === null || !input.acceptContentTypes.includes(mediaType)) {
    await response.body?.cancel();
    throw new PublicFetchContentTypeError();
  }
  const declaredLength = Number(response.headers.get("content-length") ?? Number.NaN);
  if (Number.isFinite(declaredLength) && declaredLength > input.maxBytes) {
    await response.body?.cancel();
    throw new PublicFetchTooLargeError();
  }

  return {
    status: response.status,
    finalUrl: input.url,
    headers: response.headers,
    contentType: mediaType,
    charset,
    body: await readBodyWithinLimit(response, input.maxBytes),
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// One signal covers the whole chain, so redirects can't stretch the time budget.
/** Fetch a user-supplied URL, refusing any hop that reaches a non-public address, with bounded time and size; throws only typed errors. */
export async function fetchPublicUrl({
  url,
  userAgent,
  headers = {},
  acceptContentTypes,
  timeoutMs = PUBLIC_FETCH_DEFAULT_TIMEOUT_MS,
  maxBytes = PUBLIC_FETCH_DEFAULT_MAX_BYTES,
  maxRedirects = PUBLIC_FETCH_MAX_REDIRECTS,
}: FetchPublicUrlInput): Promise<PublicFetchResponse> {
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    return await fetchHop({
      url,
      requestHeaders: { ...headers, "user-agent": userAgent },
      acceptContentTypes,
      maxBytes,
      maxRedirects,
      hopCount: 0,
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw new PublicFetchTimeoutError();
    // Transport failures differ by runtime (Node's TypeError, Bun's plain Error), so callers get one type.
    throw error instanceof AppError ? error : new PublicFetchNetworkError();
  }
}
