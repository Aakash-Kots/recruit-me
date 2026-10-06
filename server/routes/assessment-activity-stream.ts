import { Hono } from "hono";
import {
  RateLimiterMemory,
  RateLimiterRedis,
  RateLimiterRes,
} from "rate-limiter-flexible";
import {
  ASSESSMENT_ACTIVITY_STREAM_CONNECTS_PER_MINUTE,
  ASSESSMENT_ACTIVITY_STREAM_CONNECTS_WINDOW_SECONDS,
} from "@/lib/constants/assessment-activity";
import type { AssessmentActivityStreamEvent } from "@/lib/enums/assessment-activity";
import type { AssessmentActivityStreamMessage } from "@/lib/schemas";
import { redis } from "@/server/redis";
import { createEventStreamResponse } from "@/server/streaming/create-event-stream-response";
import { AssessmentActivityStreamAuthFailure } from "../lib/enums/assessment-activity";
import { authenticateActivityStream } from "../lib/helpers/assessment-activity/authenticate-activity-stream";
import { streamAssessmentActivity } from "../lib/helpers/assessment-activity/stream-assessment-activity";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BEARER_PREFIX = "Bearer ";

// Keyed on the path and run before authentication, so a reconnect loop is
// bounded before it costs a database read; a Redis outage counts per instance.
const streamConnectRateLimiter = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "assessment-activity-stream",
  points: ASSESSMENT_ACTIVITY_STREAM_CONNECTS_PER_MINUTE,
  duration: ASSESSMENT_ACTIVITY_STREAM_CONNECTS_WINDOW_SECONDS,
  insuranceLimiter: new RateLimiterMemory({
    points: ASSESSMENT_ACTIVITY_STREAM_CONNECTS_PER_MINUTE,
    duration: ASSESSMENT_ACTIVITY_STREAM_CONNECTS_WINDOW_SECONDS,
  }),
});

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

/** The candidate's live activity stream: a `changed` frame whenever their assessment's evidence moves. */
export const assessmentActivityStreamRoutes = new Hono();

// The token rides a header, not the query string, so it stays out of URLs and
// the tunnel's logs; the client reads SSE through fetch, which can send one.
assessmentActivityStreamRoutes.get(
  "/:assessmentId/activity/stream",
  async (c) => {
    const assessmentId = c.req.param("assessmentId");

    try {
      await streamConnectRateLimiter.consume(assessmentId);
    } catch (error) {
      if (!(error instanceof RateLimiterRes)) throw error;
      c.header("Retry-After", String(Math.ceil(error.msBeforeNext / 1000)));
      return c.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Too many activity stream connections, try again shortly",
          },
        },
        429,
      );
    }

    const authorization = c.req.header("Authorization");
    const token = authorization?.startsWith(BEARER_PREFIX)
      ? authorization.slice(BEARER_PREFIX.length)
      : null;
    if (!token) {
      return c.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "An activity stream token is required",
          },
        },
        401,
      );
    }

    const auth = await authenticateActivityStream({ token, assessmentId });
    if (!auth.ok) {
      return auth.failure === AssessmentActivityStreamAuthFailure.Unauthorized
        ? c.json(
            {
              error: {
                code: "UNAUTHORIZED",
                message: "The activity stream token is invalid or expired",
              },
            },
            401,
          )
        : c.json(
            {
              error: {
                code: "FORBIDDEN",
                message: "This assessment has no live activity to stream",
              },
            },
            403,
          );
    }

    const signal = c.req.raw.signal;
    return createEventStreamResponse<
      AssessmentActivityStreamEvent,
      AssessmentActivityStreamMessage["data"]
    >({
      messages: streamAssessmentActivity({ assessmentId, signal }),
      signal,
    });
  },
);
