import type { Context } from "hono";
import {
  AgenticDeviceUnauthorizedError,
  AgenticOffsetGapError,
  AgenticProjectExcludedError,
  AgenticProjectNotIncludedError,
  AgenticRangeTooLargeError,
  AgenticSetupTokenInvalidError,
} from "@/lib/errors/agentic-profile";
import { AppError, NotFoundError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Anything that is not an AppError is rethrown rather than flattened into a
// 400: an unexpected failure belongs in app.onError with its stack intact.
/** Translate a thrown domain error into the agentic-capture API's error envelope. */
export function toAgenticCaptureErrorResponse(c: Context, error: unknown): Response {
  if (!(error instanceof AppError)) throw error;

  const body = { error: { code: error.code, message: error.message } };
  if (
    error instanceof AgenticSetupTokenInvalidError ||
    error instanceof AgenticDeviceUnauthorizedError
  ) {
    return c.json(body, 401);
  }
  if (error instanceof AgenticProjectNotIncludedError) return c.json(body, 403);
  if (error instanceof NotFoundError) return c.json(body, 404);
  // The CLI rewinds to the offset the server holds and resends from there.
  if (error instanceof AgenticOffsetGapError) {
    return c.json(
      { error: { ...body.error, acknowledgedOffset: error.acknowledgedOffset } },
      409,
    );
  }
  if (error instanceof AgenticProjectExcludedError) return c.json(body, 410);
  if (error instanceof AgenticRangeTooLargeError) return c.json(body, 413);
  return c.json(body, 400);
}
