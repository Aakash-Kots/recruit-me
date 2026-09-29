import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { RateLimiterMemory } from "rate-limiter-flexible";
import {
  AGENTIC_CAPTURE_RATE_LIMIT_PER_MINUTE,
  AGENTIC_RANGE_BODY_LIMIT_BYTES,
  AGENTIC_SETUP_EXCHANGE_RATE_LIMIT_PER_MINUTE,
} from "@/lib/constants/agentic-profile";
import {
  agenticDeviceExchangeSchema,
  agenticProjectAnnouncementSchema,
} from "@/lib/schemas";
import type {
  AgenticDeviceGrant,
  AgenticDeviceIdentity,
  AgenticProjectAnnouncementAck,
  AgenticRangeAck,
} from "@/lib/types/agentic-profile";
import { announceAgenticProject } from "@/server/services/agentic-profile/announce-agentic-project";
import { exchangeAgenticSetupToken } from "@/server/services/agentic-profile/exchange-agentic-setup-token";
import { ingestAgenticRange } from "@/server/services/agentic-profile/ingest-agentic-range";
import { revokeAgenticDevice } from "@/server/services/agentic-profile/revoke-agentic-device";
import { readAgenticRangeBody } from "../lib/helpers/agentic-profile/read-agentic-range-body";
import { rateLimitByAgenticDevice } from "../lib/helpers/api/rate-limit-by-agentic-device";
import { rateLimitByClientAddress } from "../lib/helpers/api/rate-limit-by-client-address";
import { toAgenticCaptureErrorResponse } from "../lib/helpers/api/to-agentic-capture-error-response";
import {
  agenticCaptureAuthMiddleware,
  type AgenticCaptureAuthEnv,
} from "../middleware/agentic-capture-auth";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A setup token, a hostname and two short version strings, or a project's key,
// name and remote; nothing near this.
const SMALL_BODY_LIMIT_BYTES = 16 * 1024;

const RATE_LIMIT_WINDOW_SECONDS = 60;

// In memory rather than Redis: the limits stop a runaway loop or a flood of
// exchange attempts, they do not meter, and each Hono process limits its own.
const agenticExchangeRateLimiter = new RateLimiterMemory({
  keyPrefix: "agentic-exchange",
  points: AGENTIC_SETUP_EXCHANGE_RATE_LIMIT_PER_MINUTE,
  duration: RATE_LIMIT_WINDOW_SECONDS,
});

const agenticCaptureRateLimiter = new RateLimiterMemory({
  keyPrefix: "agentic-capture",
  points: AGENTIC_CAPTURE_RATE_LIMIT_PER_MINUTE,
  duration: RATE_LIMIT_WINDOW_SECONDS,
});

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// Auth is per-route, not `.use("*")`: the exchange carries its setup token in
// the body and must stay reachable before a device token exists.
/** The API `kismet profile` connects a candidate's machine through. */
export const agenticProfileRoutes = new Hono<AgenticCaptureAuthEnv>()
  .post(
    "/devices/exchange",
    bodyLimit({ maxSize: SMALL_BODY_LIMIT_BYTES }),
    // Keyed by address because no device exists yet; the token is signed and
    // single-use, so this only shields the database from a flood.
    rateLimitByClientAddress({
      limiter: agenticExchangeRateLimiter,
      message: "Too many connect attempts.",
    }),
    zValidator("json", agenticDeviceExchangeSchema),
    async (c) => {
      try {
        const grant = await exchangeAgenticSetupToken(c.req.valid("json"));
        return c.json<{ data: AgenticDeviceGrant }>({ data: grant }, 200);
      } catch (error) {
        return toAgenticCaptureErrorResponse(c, error);
      }
    },
  )
  .get(
    "/me",
    agenticCaptureAuthMiddleware,
    rateLimitByAgenticDevice({
      limiter: agenticCaptureRateLimiter,
      message: "Too many identity checks.",
    }),
    (c) => {
      const { deviceId, candidateEmail, consentVersion } = c.get("agenticDevice");
      return c.json<{ data: AgenticDeviceIdentity }>(
        { data: { deviceId, candidateEmail, consentVersion } },
        200,
      );
    },
  )
  .delete(
    "/devices/current",
    agenticCaptureAuthMiddleware,
    rateLimitByAgenticDevice({
      limiter: agenticCaptureRateLimiter,
      message: "Too many requests.",
    }),
    async (c) => {
      const { deviceId, candidateProfileId } = c.get("agenticDevice");
      try {
        await revokeAgenticDevice({ candidateProfileId, deviceId });
        return c.json({}, 200);
      } catch (error) {
        return toAgenticCaptureErrorResponse(c, error);
      }
    },
  )
  .post(
    "/projects",
    bodyLimit({ maxSize: SMALL_BODY_LIMIT_BYTES }),
    agenticCaptureAuthMiddleware,
    rateLimitByAgenticDevice({
      limiter: agenticCaptureRateLimiter,
      message: "Too many project announcements.",
    }),
    zValidator("json", agenticProjectAnnouncementSchema),
    async (c) => {
      const { candidateProfileId } = c.get("agenticDevice");
      try {
        const ack = await announceAgenticProject({
          candidateProfileId,
          announcement: c.req.valid("json"),
          receivedAt: new Date(),
        });
        return c.json<{ data: AgenticProjectAnnouncementAck }>({ data: ack }, 200);
      } catch (error) {
        return toAgenticCaptureErrorResponse(c, error);
      }
    },
  )
  .post(
    "/sessions/ranges",
    // Caps the bytes on the wire; the inflated size is capped while reading.
    bodyLimit({ maxSize: AGENTIC_RANGE_BODY_LIMIT_BYTES }),
    agenticCaptureAuthMiddleware,
    rateLimitByAgenticDevice({
      limiter: agenticCaptureRateLimiter,
      message: "Too many transcript uploads.",
    }),
    async (c) => {
      const { candidateProfileId, deviceId } = c.get("agenticDevice");
      try {
        const ack = await ingestAgenticRange({
          candidateProfileId,
          deviceId,
          range: await readAgenticRangeBody(c),
        });
        return c.json<{ data: AgenticRangeAck }>({ data: ack }, 200);
      } catch (error) {
        return toAgenticCaptureErrorResponse(c, error);
      }
    },
  );
