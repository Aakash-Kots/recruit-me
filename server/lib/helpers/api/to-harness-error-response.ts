import type { Context } from "hono";
import { AppError, NotFoundError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Anything that is not an AppError is rethrown rather than flattened into a
// 400: an unexpected failure belongs in app.onError with its stack intact.
/** Translate a thrown domain error into the harness API's error envelope. */
export function toHarnessErrorResponse(c: Context, error: unknown): Response {
  if (!(error instanceof AppError)) throw error;

  return c.json(
    { error: { code: error.code, message: error.message } },
    error instanceof NotFoundError ? 404 : 400,
  );
}
