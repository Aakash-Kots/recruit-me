import { NextResponse } from "next/server";
import {
  RateLimiterMemory,
  RateLimiterRedis,
  RateLimiterRes,
} from "rate-limiter-flexible";
import {
  WORKBENCH_TELEMETRY_MAX_BODY_BYTES,
  WORKBENCH_TELEMETRY_RATE_LIMIT,
  WORKBENCH_TELEMETRY_RATE_LIMIT_WINDOW_SECONDS,
} from "@/lib/constants/workbench";
import { SessionEventSource } from "@/lib/enums/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { partitionSessionEvents } from "@/lib/helpers/workbench/partition-session-events";
import { browserTelemetryBatchSchema } from "@/lib/schemas";
import type { ApiError } from "@/lib/types/api";
import type { SessionEventIngestResult } from "@/lib/types/workbench";
import { getUser } from "@/server/auth";
import { redis } from "@/server/redis";
import { recordSessionEvents } from "@/server/services/workbench/record-session-events";
import { sendActivityMetricsRollup } from "@/server/services/workbench/send-activity-metrics-rollup";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TelemetryErrorBody = { error: ApiError };

type TelemetryResultBody = { data: SessionEventIngestResult };

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Bounds abuse, not spend: a healthy tab sends a batch every ten seconds or so,
// well under this, and a flood from one candidate must not crowd out the rest.
const telemetryRateLimiter = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "workbench-telemetry",
  points: WORKBENCH_TELEMETRY_RATE_LIMIT,
  duration: WORKBENCH_TELEMETRY_RATE_LIMIT_WINDOW_SECONDS,
  // A Redis outage degrades to per-instance counting rather than losing every
  // batch, which also means local development needs no Redis running.
  insuranceLimiter: new RateLimiterMemory({
    points: WORKBENCH_TELEMETRY_RATE_LIMIT,
    duration: WORKBENCH_TELEMETRY_RATE_LIMIT_WINDOW_SECONDS,
  }),
});

const TEXT_ENCODER = new TextEncoder();

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toErrorResponse(
  status: number,
  error: ApiError,
  headers?: HeadersInit,
): NextResponse<TelemetryErrorBody> {
  return NextResponse.json({ error }, { status, headers });
}

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// Next rather than Hono for the same reason as search: the session cookie is
// host-scoped to the web app, and sendBeacon cannot carry a bearer token.
export const dynamic = "force-dynamic";

// The body is read as text because sendBeacon can only send text/plain without
// a CORS preflight, so the page sends JSON under that content type every time.
/** Store a batch of the candidate's workbench session events. */
export async function POST(
  request: Request,
): Promise<NextResponse<TelemetryResultBody | TelemetryErrorBody>> {
  const receivedAt = new Date();

  const user = await getUser();
  if (!user) {
    return toErrorResponse(401, {
      code: "UNAUTHORIZED",
      message: "Sign in to record workbench activity.",
    });
  }

  const tooLarge: ApiError = {
    code: "PAYLOAD_TOO_LARGE",
    message: "Telemetry batch is too large.",
  };
  if (
    Number(request.headers.get("content-length") ?? 0) >
    WORKBENCH_TELEMETRY_MAX_BODY_BYTES
  ) {
    return toErrorResponse(413, tooLarge);
  }

  try {
    await telemetryRateLimiter.consume(user.id);
  } catch (error) {
    // Only a spent budget is a rate limit; a Redis outage must not read as one.
    if (!(error instanceof RateLimiterRes)) throw error;
    return toErrorResponse(
      429,
      { code: "RATE_LIMITED", message: "Too many telemetry batches." },
      { "Retry-After": String(Math.ceil(error.msBeforeNext / 1000)) },
    );
  }

  // The header is the sender's claim; a chunked body carries none at all.
  const body = await request.text();
  if (TEXT_ENCODER.encode(body).length > WORKBENCH_TELEMETRY_MAX_BODY_BYTES) {
    return toErrorResponse(413, tooLarge);
  }

  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    json = null;
  }
  const parsed = browserTelemetryBatchSchema.safeParse(json);
  if (!parsed.success) {
    return toErrorResponse(400, {
      code: "INVALID_TELEMETRY_BATCH",
      message: "Telemetry batch is malformed.",
    });
  }

  const { events, rejectedCount } = partitionSessionEvents(parsed.data.events);

  try {
    const result = await recordSessionEvents({
      emitter: {
        source: SessionEventSource.Browser,
        userId: user.id,
        assessmentId: parsed.data.assessmentId,
      },
      events,
      sentAt: new Date(parsed.data.sentAt),
      receivedAt,
      preRejectedCount: rejectedCount,
    });
    // After the write commits, so the triggered recompute sees this batch.
    if (result.acceptedCount > 0) {
      await sendActivityMetricsRollup({
        assessmentId: parsed.data.assessmentId,
        receivedAt,
      });
    }
    return NextResponse.json({ data: result });
  } catch (error) {
    // Someone else's assessment reads exactly like one that does not exist.
    if (!(error instanceof AssessmentNotFoundError)) throw error;
    return toErrorResponse(404, { code: error.code, message: error.message });
  }
}
