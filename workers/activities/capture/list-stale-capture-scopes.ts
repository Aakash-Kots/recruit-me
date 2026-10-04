import type { StaleCaptureScopePage } from "@/lib/types/capture";
import { listStaleCaptureScopes } from "@/server/services/capture/list-stale-capture-scopes";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListStaleCaptureScopesActivityInput = {
  afterScopeId: string | null;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** List one page of capture scopes a projector version bump left stale. */
export async function executeListStaleCaptureScopesActivity({
  afterScopeId,
}: ListStaleCaptureScopesActivityInput): Promise<StaleCaptureScopePage> {
  return listStaleCaptureScopes({ afterScopeId });
}
