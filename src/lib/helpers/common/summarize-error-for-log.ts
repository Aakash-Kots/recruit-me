import { AppError } from "@/lib/errors/common";
import type { LoggableErrorSummary } from "@/lib/types/logging";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Postgres errors carry their SQLSTATE this way, and Drizzle wraps them one
// level down in `cause`, so both the value itself and its cause are checked.
function readStringCode(value: unknown): string | null {
  return typeof value === "object" &&
    value !== null &&
    "code" in value &&
    typeof value.code === "string"
    ? value.code
    : null;
}

// Never the message: it can embed a query parameter such as an email address
// or a sign-in link, and nothing may write those to a log.
/** Summarizes an unknown thrown value for logging, without its message. */
export function summarizeErrorForLog(error: unknown): LoggableErrorSummary {
  const name = error instanceof Error ? error.name : typeof error;

  if (error instanceof AppError) return { name, code: error.code };

  const code =
    readStringCode(error) ??
    (error instanceof Error ? readStringCode(error.cause) : null);
  return { name, code };
}
