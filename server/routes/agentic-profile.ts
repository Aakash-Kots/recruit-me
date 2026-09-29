import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { RateLimiterMemory } from "rate-limiter-flexible";
import {
  AGENTIC_CAPTURE_RATE_LIMIT_PER_MINUTE,
  AGENTIC_SETUP_EXCHANGE_RATE_LIMIT_PER_MINUTE,
} from "@/lib/constants/agentic-profile";
import { agenticDeviceExchangeSchema } from "@/lib/schemas";
import type {
  AgenticDeviceGrant,
  AgenticDeviceIdentity,
} from "@/lib/types/agentic-profile";
import { exchangeAgenticSetupToken } from "@/server/services/agentic-profile/exchange-agentic-setup-token";
import { revokeAgenticDevice } from "@/server/services/agentic-profile/revoke-agentic-device";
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

// A setup token, a hostname and two short version strings; nothing near this.
const EXCHANGE_BODY_LIMIT_BYTES = 16 * 1024;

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
/** The API `recruit-me profile` connects a candidate's machine through. */
export const agenticProfileRoutes = new Hono<AgenticCaptureAuthEnv>()
  .post(
    "/devices/exchange",
    bodyLimit({ maxSize: EXCHANGE_BODY_LIMIT_BYTES }),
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
  );
