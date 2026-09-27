import "server-only";
import { refresh } from "next/cache";
import type { ZodType } from "zod/v4";
import { getUser } from "@/server/auth";
import { AppError } from "@/lib/errors/common";
import type { ActionResult } from "@/lib/types/api";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthedUser = NonNullable<Awaited<ReturnType<typeof getUser>>>;

type AuthenticatedActionHandlerArgs<TInput> = {
  input: TInput;
  user: AuthedUser;
  /** The instant the server received the request, before auth and parsing. */
  receivedAt: Date;
};

type AuthenticatedActionConfig<TInput, TOutput> = {
  schema: ZodType<TInput>;
  handler: (args: AuthenticatedActionHandlerArgs<TInput>) => Promise<TOutput>;
  /** Re-render the caller's route in the action's own response, so an optimistic UI settles without a second round trip. */
  refreshRouter?: boolean;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/**
 * Wrap a server action with auth + Zod parsing + typed-error mapping.
 * Returns a discriminated ActionResult instead of throwing to the client.
 */
export function createAuthenticatedAction<TInput, TOutput>(
  config: AuthenticatedActionConfig<TInput, TOutput>,
) {
  return async (rawInput: unknown): Promise<ActionResult<TOutput>> => {
    // Captured first: time-bound decisions are judged at receipt, so auth and
    // parsing latency can never push a request past a deadline it beat.
    const receivedAt = new Date();
    const user = await getUser();
    if (!user) {
      return { ok: false, error: { code: "UNAUTHORIZED", message: "Not signed in" } };
    }

    const parsed = config.schema.safeParse(rawInput);
    if (!parsed.success) {
      // A ZodError's own message is the issue list as JSON; each issue's message
      // is the sentence its schema wrote for a person to read.
      return {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues.map((issue) => issue.message).join(". "),
        },
      };
    }

    try {
      const data = await config.handler({ input: parsed.data, user, receivedAt });
      if (config.refreshRouter) refresh();
      return { ok: true, data };
    } catch (error) {
      if (error instanceof AppError) {
        return { ok: false, error: { code: error.code, message: error.message } };
      }
      throw error;
    }
  };
}
