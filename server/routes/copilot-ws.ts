import { Hono } from "hono";
import { upgradeWebSocket } from "hono/bun";
import type { WSContext } from "hono/ws";
import {
  RateLimiterMemory,
  RateLimiterRedis,
  RateLimiterRes,
} from "rate-limiter-flexible";
import {
  COPILOT_ORGANIZATION_RATE_LIMIT,
  COPILOT_RATE_LIMIT_WINDOW_SECONDS,
  COPILOT_USER_RATE_LIMIT,
} from "@/lib/constants/copilot";
import {
  CopilotClientFrameKind,
  CopilotThreadAccess,
} from "@/lib/enums/copilot";
import { CopilotReadOnlyError } from "@/lib/errors/copilot";
import { copilotClientFrameSchema } from "@/lib/schemas";
import type {
  CopilotAccessTokenClaims,
  CopilotClientFrame,
  CopilotEntityRef,
} from "@/lib/schemas";
import { redis } from "@/server/redis";
import { authenticateCopilotUpgrade } from "../lib/helpers/copilot/authenticate-copilot-upgrade";
import {
  attachCopilotSocket,
  cancelCopilotTurn,
  detachCopilotSocket,
  isCopilotTurnRunning,
  replayCopilotFrames,
  sendCopilotFailure,
  startCopilotTurn,
} from "../services/copilot/copilot-hub";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DispatchUserMessageInput = {
  claims: CopilotAccessTokenClaims;
  socket: WSContext;
  text: string;
  focus: readonly CopilotEntityRef[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RATE_LIMIT_KEY_PREFIX = "copilot-turn";

// Rolling-hour budgets per member and per workspace; a Redis outage degrades to
// per-instance counting rather than blocking every recruiter, like the app's other limiters.
const userTurnRateLimiter = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: `${RATE_LIMIT_KEY_PREFIX}:user`,
  points: COPILOT_USER_RATE_LIMIT,
  duration: COPILOT_RATE_LIMIT_WINDOW_SECONDS,
  insuranceLimiter: new RateLimiterMemory({
    points: COPILOT_USER_RATE_LIMIT,
    duration: COPILOT_RATE_LIMIT_WINDOW_SECONDS,
  }),
});

const organizationTurnRateLimiter = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: `${RATE_LIMIT_KEY_PREFIX}:organization`,
  points: COPILOT_ORGANIZATION_RATE_LIMIT,
  duration: COPILOT_RATE_LIMIT_WINDOW_SECONDS,
  insuranceLimiter: new RateLimiterMemory({
    points: COPILOT_ORGANIZATION_RATE_LIMIT,
    duration: COPILOT_RATE_LIMIT_WINDOW_SECONDS,
  }),
});

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Parse and validate a client frame, returning null on anything malformed. */
function parseClientFrame(data: unknown): CopilotClientFrame | null {
  if (typeof data !== "string") return null;
  try {
    const parsed = copilotClientFrameSchema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Spend one turn from a limiter, returning false when its budget is exhausted. */
async function tryConsumeTurn(
  limiter: RateLimiterRedis,
  key: string,
): Promise<boolean> {
  try {
    await limiter.consume(key);
    return true;
  } catch (error: unknown) {
    if (error instanceof RateLimiterRes) return false;
    throw error;
  }
}

/** Rate-limit, guard against a concurrent turn, then start one for this thread. */
async function dispatchUserMessage({
  claims,
  socket,
  text,
  focus,
}: DispatchUserMessageInput): Promise<void> {
  try {
    if (!(await tryConsumeTurn(userTurnRateLimiter, claims.userId))) {
      sendCopilotFailure(
        claims.threadId,
        socket,
        "You have reached your hourly Copilot limit. Try again later.",
      );
      return;
    }
    if (
      !(await tryConsumeTurn(organizationTurnRateLimiter, claims.organizationId))
    ) {
      sendCopilotFailure(
        claims.threadId,
        socket,
        "This workspace has reached its hourly Copilot limit. Try again later.",
      );
      return;
    }

    if (isCopilotTurnRunning(claims.threadId)) return;
    startCopilotTurn({
      organizationId: claims.organizationId,
      actorUserId: claims.userId,
      threadId: claims.threadId,
      userText: text,
      focus,
    });
  } catch (error: unknown) {
    // Called as a floating promise, so any dispatch fault (limiter infra, turn
    // kickoff) must reach the client as a failure frame rather than vanish.
    console.error("[copilot] failed to dispatch user message", error);
    sendCopilotFailure(
      claims.threadId,
      socket,
      "Copilot could not start. Try again.",
    );
  }
}

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// The upgrade always succeeds so the client learns why it was refused through a
// 4401/4403/4404 close code, matching the workbench socket's contract.
/** The workspace copilot WebSocket: one logical stream per thread. */
export const copilotWsRoutes = new Hono().get(
  "/ws",
  upgradeWebSocket(async (c) => {
    const auth = await authenticateCopilotUpgrade(c.req.query("token") ?? "");
    return {
      onOpen(_evt, ws) {
        if (!auth.ok) {
          ws.close(auth.code, "unauthorized");
          return;
        }
        attachCopilotSocket(auth.claims.threadId, ws);
      },
      onMessage(evt, ws) {
        if (!auth.ok) return;
        const frame = parseClientFrame(evt.data);
        if (frame === null) {
          console.warn("[copilot] dropped a malformed client frame");
          return;
        }
        // A reading manager watches the author's turns live but can never drive them;
        // their UI offers no composer, so only a crafted frame lands here.
        const isReader = auth.claims.access === CopilotThreadAccess.Reader;
        switch (frame.kind) {
          case CopilotClientFrameKind.UserMessage:
            if (isReader) {
              sendCopilotFailure(
                auth.claims.threadId,
                ws,
                new CopilotReadOnlyError().message,
              );
              return;
            }
            void dispatchUserMessage({
              claims: auth.claims,
              socket: ws,
              text: frame.text,
              focus: frame.focus,
            });
            return;
          case CopilotClientFrameKind.Cancel:
            if (!isReader) cancelCopilotTurn(auth.claims.threadId);
            return;
          case CopilotClientFrameKind.Attach:
            replayCopilotFrames(auth.claims.threadId, ws, frame.lastSeq);
            return;
        }
      },
      onClose(_evt, ws) {
        if (auth.ok) detachCopilotSocket(auth.claims.threadId, ws);
      },
    };
  }),
);
