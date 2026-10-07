import { Hono } from "hono";
import { upgradeWebSocket } from "hono/bun";
import type { WSContext } from "hono/ws";
import {
  RateLimiterMemory,
  RateLimiterRedis,
  RateLimiterRes,
} from "rate-limiter-flexible";
import {
  COPILOT_ACTION_DECISION_RATE_LIMIT,
  COPILOT_ORGANIZATION_RATE_LIMIT,
  COPILOT_RATE_LIMIT_WINDOW_SECONDS,
  COPILOT_USER_RATE_LIMIT,
} from "@/lib/constants/copilot";
import {
  type CopilotActionDecision,
  CopilotClientFrameKind,
  CopilotThreadAccess,
  CopilotTurnFailure,
} from "@/lib/enums/copilot";
import { AppError } from "@/lib/errors/common";
import { CopilotReadOnlyError } from "@/lib/errors/copilot";
import { copilotClientFrameSchema } from "@/lib/schemas";
import type {
  CopilotAccessTokenClaims,
  CopilotClientFrame,
  CopilotEntityRef,
} from "@/lib/schemas";
import { redis } from "@/server/redis";
import { decideCopilotAction } from "@/server/services/copilot/decide-copilot-action";
import { authenticateCopilotUpgrade } from "../lib/helpers/copilot/authenticate-copilot-upgrade";
import {
  attachCopilotSocket,
  cancelCopilotTurn,
  detachCopilotSocket,
  isCopilotTurnRunning,
  publishCopilotActionUpdate,
  replayCopilotFrames,
  sendCopilotActionDecisionFailure,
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

type DispatchActionDecisionInput = {
  claims: CopilotAccessTokenClaims;
  socket: WSContext;
  actionId: string;
  decision: CopilotActionDecision;
  timeZone: string;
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

// Decisions spend no model tokens, so they get their own budget rather than a
// turn's; it only stops a scripted client hammering the domain services.
const actionDecisionRateLimiter = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "copilot-action-decision",
  points: COPILOT_ACTION_DECISION_RATE_LIMIT,
  duration: COPILOT_RATE_LIMIT_WINDOW_SECONDS,
  insuranceLimiter: new RateLimiterMemory({
    points: COPILOT_ACTION_DECISION_RATE_LIMIT,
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

/** Spend one point from a limiter, returning false when its budget is exhausted. */
async function tryConsume(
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
    if (!(await tryConsume(userTurnRateLimiter, claims.userId))) {
      sendCopilotFailure({
        threadId: claims.threadId,
        socket,
        message: "You have reached your hourly Copilot limit. Try again later.",
        reason: CopilotTurnFailure.UserRateLimited,
      });
      return;
    }
    if (
      !(await tryConsume(organizationTurnRateLimiter, claims.organizationId))
    ) {
      sendCopilotFailure({
        threadId: claims.threadId,
        socket,
        message:
          "This workspace has reached its hourly Copilot limit. Try again later.",
        reason: CopilotTurnFailure.WorkspaceRateLimited,
      });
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
    sendCopilotFailure({
      threadId: claims.threadId,
      socket,
      message: "Copilot could not start. Try again.",
      reason: CopilotTurnFailure.Errored,
    });
  }
}

// A refused or failed domain call is not an error here: decideCopilotAction marks the
// action failed and returns it, so only access, limits and faults reach the catch.
/** Rate-limit, then confirm or dismiss one action and publish its new state. */
async function dispatchActionDecision({
  claims,
  socket,
  actionId,
  decision,
  timeZone,
}: DispatchActionDecisionInput): Promise<void> {
  const fail = (message: string): void =>
    sendCopilotActionDecisionFailure({
      threadId: claims.threadId,
      socket,
      actionId,
      message,
    });
  try {
    if (!(await tryConsume(actionDecisionRateLimiter, claims.userId))) {
      fail(
        "You have made too many Copilot decisions this hour. Try again later.",
      );
      return;
    }
    const action = await decideCopilotAction({
      organizationId: claims.organizationId,
      threadId: claims.threadId,
      actorUserId: claims.userId,
      actionId,
      decision,
      timeZone,
    });
    publishCopilotActionUpdate(claims.threadId, action);
  } catch (error: unknown) {
    if (error instanceof AppError) {
      fail(error.message);
      return;
    }
    console.error("[copilot] failed to decide an action", error);
    fail("Copilot could not record that decision. Try again.");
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
              sendCopilotFailure({
                threadId: auth.claims.threadId,
                socket: ws,
                message: new CopilotReadOnlyError().message,
                reason: CopilotTurnFailure.Errored,
              });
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
          case CopilotClientFrameKind.ActionDecision:
            if (isReader) {
              sendCopilotActionDecisionFailure({
                threadId: auth.claims.threadId,
                socket: ws,
                actionId: frame.actionId,
                message: new CopilotReadOnlyError().message,
              });
              return;
            }
            void dispatchActionDecision({
              claims: auth.claims,
              socket: ws,
              actionId: frame.actionId,
              decision: frame.decision,
              timeZone: frame.timeZone,
            });
            return;
        }
      },
      onClose(_evt, ws) {
        if (auth.ok) detachCopilotSocket(auth.claims.threadId, ws);
      },
    };
  }),
);
