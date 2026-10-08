import type { Context, Next } from "hono";
import { ASSESSMENT_EVAL_MAX_COST_NANO_USD } from "@/lib/constants/assessment-evals";
import {
  EvalRunBudgetExhaustedError,
  EvalRunNotAuthenticatedError,
} from "@/lib/errors/assessment-evals";
import { AnthropicErrorType } from "@/lib/enums/ai";
import type { AuthenticatedEvalRun } from "@/lib/types/assessment-evals";
import { authenticateEvalRunToken } from "@/server/services/assessment-evals/authenticate-eval-run-token";
import type { AnthropicErrorBody } from "../lib/types/eval-model-proxy";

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

// Errors are Anthropic-shaped because the caller is an Anthropic SDK client, which
// sends its key as `x-api-key`. The cap is read before forwarding, so concurrent
// calls can overshoot it by one.
/** Require a running eval run's proxy token with budget left; set the run on the context. */
export async function evalRunAuthMiddleware(
  c: Context<EvalRunAuthEnv>,
  next: Next,
) {
  const authorization = c.req.header("Authorization");
  const token =
    c.req.header("x-api-key") ??
    (authorization?.startsWith("Bearer ")
      ? authorization.slice("Bearer ".length)
      : null);

  if (token === null) {
    const missing = new EvalRunNotAuthenticatedError("Missing token");
    console.error(
      `[eval-model-proxy] auth REJECTED: no token on ${c.req.method} ${c.req.path}`,
    );
    return c.json<AnthropicErrorBody>(
      {
        type: "error",
        error: {
          type: AnthropicErrorType.Authentication,
          message: missing.message,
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
    return c.json<AnthropicErrorBody>(
      {
        type: "error",
        error: {
          type: AnthropicErrorType.Authentication,
          message: error.message,
        },
      },
      401,
    );
  }

  if (evalRun.costNanoUsd >= ASSESSMENT_EVAL_MAX_COST_NANO_USD[evalRun.eval]) {
    const exhausted = new EvalRunBudgetExhaustedError();
    console.error(
      `[eval-model-proxy] budget REJECTED: run ${evalRun.runId} attempt ${evalRun.attempt} has spent ${evalRun.costNanoUsd} nano-USD`,
    );
    return c.json<AnthropicErrorBody>(
      {
        type: "error",
        error: {
          type: AnthropicErrorType.Billing,
          message: exhausted.message,
        },
      },
      402,
    );
  }

  c.set("evalRun", evalRun);
  await next();
}
