import type { Context } from "hono";
import { AppError, NotFoundError } from "@/lib/errors/common";
import { HarnessCaptureCommittedError } from "@/lib/errors/harness";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Anything that is not an AppError is rethrown rather than flattened into a
// 400: an unexpected failure belongs in app.onError with its stack intact.
/** Translate a thrown domain error into the harness API's error envelope. */
export function toHarnessErrorResponse(c: Context, error: unknown): Response {
  if (!(error instanceof AppError)) throw error;

  const body = { error: { code: error.code, message: error.message } };
  if (error instanceof NotFoundError) return c.json(body, 404);
  if (error instanceof HarnessCaptureCommittedError) return c.json(body, 409);
  return c.json(body, 400);
}
