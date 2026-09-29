import type { Context, Next } from "hono";
import { AiKeyProvider } from "@/lib/enums/ai-keys";
import {
  AiKeyBudgetExhaustedError,
  AiKeyForbiddenError,
  AiKeyNotAuthenticatedError,
} from "@/lib/errors/ai-keys";
import type { AuthenticatedAiKey } from "@/lib/types/ai-keys";
import { authenticateCandidateAiKey } from "@/server/services/ai-key/authenticate-candidate-ai-key";
import { AI_PROVIDER_ADAPTERS } from "@/server/services/ai-key-proxy/providers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Shared Hono env so AI key proxy routes don't redeclare the authenticated context. */
export type AiKeyAuthEnv = {
  Variables: {
    aiKey: AuthenticatedAiKey;
  };
};

// /////////////////////////////////////////////
/* Middleware */
// /////////////////////////////////////////////

// Each SDK sends its key its own way: Anthropic in x-api-key, OpenAI-style
// clients as a bearer, Google in x-goog-api-key or `?key=`. Any one is accepted.
/** Require a live candidate AI key for the path's provider; refuse in that provider's error shape. */
export async function aiKeyAuthMiddleware(
  c: Context<AiKeyAuthEnv>,
  next: Next,
) {
  const provider = Object.values(AiKeyProvider).find(
    (entry) => entry === c.req.param("provider"),
  );
  if (provider === undefined) return c.notFound();
  const adapter = AI_PROVIDER_ADAPTERS[provider];

  const bearer = c.req.header("Authorization");
  // Blank values are skipped: Claude Code on a bearer token still sends an empty x-api-key.
  const token = [
    c.req.header("x-api-key"),
    bearer?.startsWith("Bearer ") ? bearer.slice("Bearer ".length) : undefined,
    c.req.header("x-goog-api-key"),
    c.req.query("key"),
  ].find((candidate) => candidate !== undefined && candidate.trim() !== "");

  if (token === undefined) {
    return c.json(
      adapter.formatError({ status: 401, message: "Missing AI key" }),
      401,
    );
  }

  try {
    c.set(
      "aiKey",
      await authenticateCandidateAiKey({ token, provider, now: new Date() }),
    );
  } catch (error) {
    const status =
      error instanceof AiKeyNotAuthenticatedError
        ? 401
        : error instanceof AiKeyForbiddenError
          ? 403
          : error instanceof AiKeyBudgetExhaustedError
            ? 402
            : null;
    if (status === null || !(error instanceof Error)) throw error;
    return c.json(
      adapter.formatError({ status, message: error.message }),
      status,
    );
  }

  await next();
}
