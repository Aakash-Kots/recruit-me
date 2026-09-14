import { Hono } from "hono";
import { upgradeWebSocket } from "hono/bun";
import type { WSContext } from "hono/ws";
import {
  RateLimiterMemory,
  RateLimiterRedis,
  RateLimiterRes,
} from "rate-limiter-flexible";
import { RECRUITER_CHAT_RATE_LIMIT } from "@/lib/constants/recruiter-chat";
import { RecruiterChatClientFrameKind } from "@/lib/enums/recruiter-chat";
import { assessmentChatClientFrameSchema } from "@/lib/schemas";
import type {
  AssessmentChatAccessTokenClaims,
  AssessmentChatClientFrame,
} from "@/lib/schemas";
import { redis } from "@/server/redis";
import { authenticateChatUpgrade } from "../lib/helpers/recruiter-chat/authenticate-chat-upgrade";
import {
  attachChatSocket,
  cancelChatTurn,
  detachChatSocket,
  isChatTurnRunning,
  replayChatFrames,
  sendChatFailure,
  startChatTurn,
} from "../services/recruiter-chat/assessment-chat-hub";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// One rolling-hour budget per organization; a Redis outage degrades to per-instance
// counting rather than blocking every recruiter, mirroring the app's other limiters.
const RATE_LIMIT_WINDOW_SECONDS = 60 * 60;
const chatTurnRateLimiter = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "recruiter-chat-turn",
  points: RECRUITER_CHAT_RATE_LIMIT,
  duration: RATE_LIMIT_WINDOW_SECONDS,
  insuranceLimiter: new RateLimiterMemory({
    points: RECRUITER_CHAT_RATE_LIMIT,
    duration: RATE_LIMIT_WINDOW_SECONDS,
  }),
});

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Parse and validate a client frame, returning null on anything malformed. */
function parseClientFrame(data: unknown): AssessmentChatClientFrame | null {
  if (typeof data !== "string") return null;
  try {
    const parsed = assessmentChatClientFrameSchema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Rate-limit, guard against a concurrent turn, then start one for this thread. */
async function dispatchUserMessage(
  claims: AssessmentChatAccessTokenClaims,
  socket: WSContext,
  text: string,
): Promise<void> {
  try {
    try {
      await chatTurnRateLimiter.consume(claims.organizationId);
    } catch (error: unknown) {
      if (!(error instanceof RateLimiterRes)) throw error;
      sendChatFailure(
        claims.threadId,
        socket,
        "This assessment's chat has reached its hourly limit. Try again later.",
      );
      return;
    }

    if (isChatTurnRunning(claims.threadId)) return;
    startChatTurn({
      organizationId: claims.organizationId,
      actorUserId: claims.userId,
      assessmentId: claims.assessmentId,
      threadId: claims.threadId,
      userText: text,
    });
  } catch (error: unknown) {
    // Called as a floating promise, so any dispatch fault (limiter infra, turn
    // kickoff) must reach the client as a failure frame rather than vanish.
    console.error("[assessment-chat] failed to dispatch user message", error);
    sendChatFailure(
      claims.threadId,
      socket,
      "The assistant could not start. Try again.",
    );
  }
}

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// The upgrade always succeeds so the client learns why it was refused through a
// 4401/4403/4404 close code, matching the workbench socket's contract.
/** The recruiter assessment chat WebSocket: one logical stream per thread. */
export const assessmentChatWsRoutes = new Hono().get(
  "/ws",
  upgradeWebSocket(async (c) => {
    const auth = await authenticateChatUpgrade(c.req.query("token") ?? "");
    return {
      onOpen(_evt, ws) {
        if (!auth.ok) {
          ws.close(auth.code, "unauthorized");
          return;
        }
        attachChatSocket(auth.claims.threadId, ws);
      },
      onMessage(evt, ws) {
        if (!auth.ok) return;
        const frame = parseClientFrame(evt.data);
        if (frame === null) {
          console.warn("[assessment-chat] dropped a malformed client frame");
          return;
        }
        switch (frame.kind) {
          case RecruiterChatClientFrameKind.UserMessage:
            void dispatchUserMessage(auth.claims, ws, frame.text);
            return;
          case RecruiterChatClientFrameKind.Cancel:
            cancelChatTurn(auth.claims.threadId);
            return;
          case RecruiterChatClientFrameKind.Attach:
            replayChatFrames(auth.claims.threadId, ws, frame.lastSeq);
            return;
        }
      },
      onClose(_evt, ws) {
        if (auth.ok) detachChatSocket(auth.claims.threadId, ws);
      },
    };
  }),
);
