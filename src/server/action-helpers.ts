import "server-only";
import type { ZodType } from "zod/v4";
import { getUser } from "@/server/auth";
import { AppError } from "@/lib/errors/common";
import type { ActionResult } from "@/lib/types/api";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthedUser = NonNullable<Awaited<ReturnType<typeof getUser>>>;

type AuthenticatedActionConfig<TInput, TOutput> = {
  schema: ZodType<TInput>;
  handler: (args: { input: TInput; user: AuthedUser }) => Promise<TOutput>;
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
      const data = await config.handler({ input: parsed.data, user });
      return { ok: true, data };
    } catch (error) {
      if (error instanceof AppError) {
        return { ok: false, error: { code: error.code, message: error.message } };
      }
      throw error;
    }
  };
}
