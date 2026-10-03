import { readStringField } from "@/lib/helpers/common/read-string-field";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Only the error's name and database code are logged: a failed query's message
// carries its bound parameters, and a hook's parameters are the candidate's prompts.
/** Log each write a harness route ran side by side that failed, without its payload. */
export function logRejectedIngests(
  outcomes: readonly PromiseSettledResult<unknown>[],
): void {
  for (const outcome of outcomes) {
    if (outcome.status === "fulfilled") continue;
    const { reason } = outcome;
    console.error("[harness] ingest failed", {
      name: reason instanceof Error ? reason.name : typeof reason,
      code:
        reason instanceof Error ? readStringField(reason.cause, "code") : null,
    });
  }
}
