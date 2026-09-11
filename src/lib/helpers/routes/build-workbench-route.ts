import { AppRoute } from "@/lib/enums/routes";
import type { BuildWorkbenchRouteInput } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The path of one assessment's workbench surface. */
export function buildWorkbenchRoute({
  assessmentId,
}: BuildWorkbenchRouteInput): string {
  return `${AppRoute.Assessments}/${encodeURIComponent(assessmentId)}/workbench`;
}
