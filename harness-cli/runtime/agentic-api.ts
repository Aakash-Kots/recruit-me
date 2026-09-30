import { gzipSync } from "node:zlib";
import { setTimeout as sleep } from "node:timers/promises";
import { AGENTIC_CLI_VERSION_HEADER } from "@/lib/constants/agentic-profile";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** The HTTP methods the agentic profile routes take. */
export enum AgenticApiMethod {
  Get = "GET",
  Post = "POST",
  Delete = "DELETE",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One request to `/api/agentic-profile` on the configured origin. */
export type AgenticApiRequest = {
  apiOrigin: string;
  method: AgenticApiMethod;
  /** The route below `/api/agentic-profile`, starting with a slash. */
  path: string;
  /** Absent only for the setup-token exchange, which carries its token in the body. */
  deviceToken?: string;
  body?: unknown;
  /** Gzip the JSON body; the range route inflates it. */
  gzip?: boolean;
  /** Epoch ms the request must settle by; a hook sets it so it never outlives its budget. */
  deadlineMs?: number;
};

/** A route's status and parsed JSON body, or null when the body is not JSON. */
export type AgenticApiResponse = {
  status: number;
  body: unknown;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROUTE_PREFIX = "/api/agentic-profile";

// Generous: a 4 MB range on a slow uplink still lands well inside it.
const REQUEST_TIMEOUT_MS = 60_000;

const TOO_MANY_REQUESTS = 429;
const MAX_RATE_LIMITED_ATTEMPTS = 3;
const MAX_RETRY_AFTER_MS = 60_000;
const DEFAULT_RETRY_AFTER_MS = 5_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toHeaders(request: AgenticApiRequest): Record<string, string> {
  return {
    [AGENTIC_CLI_VERSION_HEADER]: process.env.KISMET_CLI_VERSION ?? "dev",
    ...(request.deviceToken
      ? { Authorization: `Bearer ${request.deviceToken}` }
      : {}),
    ...(request.body === undefined ? {} : { "Content-Type": "application/json" }),
    ...(request.gzip ? { "Content-Encoding": "gzip" } : {}),
  };
}

function toBody(request: AgenticApiRequest): BodyInit | undefined {
  if (request.body === undefined) return undefined;
  const json = JSON.stringify(request.body);
  return request.gzip ? new Uint8Array(gzipSync(json)) : json;
}

// `Retry-After` in seconds, the form the rate limiter sends; capped so a
// misbehaving proxy can't park the CLI for hours.
function retryAfterMs(response: Response): number {
  const seconds = Number(response.headers.get("Retry-After"));
  return Number.isFinite(seconds) && seconds > 0
    ? Math.min(seconds * 1000, MAX_RETRY_AFTER_MS)
    : DEFAULT_RETRY_AFTER_MS;
}

// Infinite without a deadline, so a connect or sync keeps its own timeouts.
/** Milliseconds left before an optional epoch-ms deadline. */
export function msUntilDeadline(deadlineMs: number | undefined): number {
  return deadlineMs === undefined ? Number.POSITIVE_INFINITY : deadlineMs - Date.now();
}

// /////////////////////////////////////////////
/* Client */
// /////////////////////////////////////////////

// Throws on a network failure or timeout; every HTTP status, 429 aside, is the
// caller's to interpret.
/** Call one agentic profile route, waiting out rate limits. */
export async function callAgenticApi(
  request: AgenticApiRequest,
): Promise<AgenticApiResponse> {
  const url = `${request.apiOrigin}${ROUTE_PREFIX}${request.path}`;
  const body = toBody(request);

  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(url, {
      method: request.method,
      headers: toHeaders(request),
      body,
      signal: AbortSignal.timeout(
        Math.max(0, Math.min(REQUEST_TIMEOUT_MS, msUntilDeadline(request.deadlineMs))),
      ),
    });
    // A rate limit is waited out only when the wait ends before the deadline.
    const waitMs = retryAfterMs(response);
    if (
      response.status === TOO_MANY_REQUESTS &&
      attempt < MAX_RATE_LIMITED_ATTEMPTS &&
      waitMs < msUntilDeadline(request.deadlineMs)
    ) {
      await sleep(waitMs);
      continue;
    }
    const text = await response.text();
    try {
      return { status: response.status, body: JSON.parse(text) as unknown };
    } catch {
      return { status: response.status, body: null };
    }
  }
}
