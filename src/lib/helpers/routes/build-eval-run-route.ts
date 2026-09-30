import { AppRoute } from "@/lib/enums/routes";
import type { BuildEvalRunProgressStreamRouteInput } from "@/lib/types/code-review";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The Server-Sent Events endpoint one eval run's live progress streams from. */
export function buildEvalRunProgressStreamRoute({
  runId,
  connection,
}: BuildEvalRunProgressStreamRouteInput): string {
  return `${AppRoute.EvalRunsApi}/${encodeURIComponent(runId)}/progress?connection=${connection}`;
}
