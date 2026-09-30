import type { Context, Next } from "hono";
import { CODE_REVIEW_MAX_COST_NANO_USD } from "@/lib/constants/code-review";
import {
  EvalRunBudgetExhaustedError,
  EvalRunNotAuthenticatedError,
} from "@/lib/errors/assessment-evals";
import type { AuthenticatedEvalRun } from "@/lib/types/assessment-evals";
import { authenticateEvalRunToken } from "@/server/services/assessment-evals/authenticate-eval-run-token";
import { OpenAiErrorType } from "../lib/enums/eval-model-proxy";
import type { OpenAiErrorBody } from "../lib/types/eval-model-proxy";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Shared Hono env so eval model proxy routes don't redeclare the authenticated run. */
export type EvalRunAuthEnv = {
  Variables: {
    evalRun: AuthenticatedEvalRun;
  };
};

// /////////////////////////////////////////////
/* Middleware */
// /////////////////////////////////////////////

// Errors are OpenAI-shaped because the caller is an OpenAI-compatible provider client.
/** Require a running eval run's token; set the run on the context. */
export async function evalRunAuthMiddleware(
  c: Context<EvalRunAuthEnv>,
  next: Next,
) {
  const header = c.req.header("Authorization");
  const token = header?.startsWith("Bearer ")
    ? header.slice("Bearer ".length)
    : null;

  if (token === null) {
    const missing = new EvalRunNotAuthenticatedError("Missing token");
    console.error(
      `[eval-model-proxy] auth REJECTED: no Bearer token on ${c.req.method} ${c.req.path}`,
    );
    return c.json<OpenAiErrorBody>(
      {
        error: {
          message: missing.message,
          type: OpenAiErrorType.Authentication,
          code: missing.code,
        },
      },
      401,
    );
  }

  let evalRun: AuthenticatedEvalRun;
  try {
    evalRun = await authenticateEvalRunToken({ token });
  } catch (error) {
    if (!(error instanceof EvalRunNotAuthenticatedError)) throw error;
    return c.json<OpenAiErrorBody>(
      {
        error: {
          message: error.message,
          type: OpenAiErrorType.Authentication,
          code: error.code,
        },
      },
      401,
    );
  }

  c.set("evalRun", evalRun);
  await next();
}

// Separate from auth so a run that has spent its budget can still report how it
// ended. The cap is read before forwarding, so concurrent calls can overshoot it by one.
/** Refuse an authenticated eval run that has spent its model budget. */
export async function evalRunBudgetMiddleware(
  c: Context<EvalRunAuthEnv>,
  next: Next,
) {
  const evalRun = c.get("evalRun");
  if (evalRun.costNanoUsd >= CODE_REVIEW_MAX_COST_NANO_USD) {
    const exhausted = new EvalRunBudgetExhaustedError();
    console.error(
      `[eval-model-proxy] budget REJECTED: run ${evalRun.runId} attempt ${evalRun.attempt} has spent ${evalRun.costNanoUsd} nano-USD`,
    );
    return c.json<OpenAiErrorBody>(
      {
        error: {
          message: exhausted.message,
          type: OpenAiErrorType.InsufficientQuota,
          code: exhausted.code,
        },
      },
      402,
    );
  }

  await next();
}
