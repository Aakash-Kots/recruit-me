import { CopilotToolName } from "@/lib/enums/copilot";
import type { ToolDefinition } from "@/lib/types/ai";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { buildActionTools } from "@/server/services/copilot/build-action-tools";
import { buildAssessmentTools } from "@/server/services/copilot/build-assessment-tools";
import { buildSearchCompanyContextTool } from "@/server/services/copilot/build-search-company-context-tool";
import { buildSearchWorkspaceTool } from "@/server/services/copilot/build-search-workspace-tool";
import { buildWorkspaceTools } from "@/server/services/copilot/build-workspace-tools";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// `threadId` and `now` are the turn's: proposals attach to its tool rows and every
// read and expiry in it shares one clock.
type BuildCopilotToolsInput = {
  organizationId: string;
  actorUserId: string;
  threadId: string;
  now: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Every tool the copilot model may call: the two searches, the workspace and assessment reads, then the proposals. */
export function buildCopilotTools({
  organizationId,
  actorUserId,
  threadId,
  now,
  database = dbRead,
}: BuildCopilotToolsInput): ToolDefinition<CopilotToolName>[] {
  return [
    buildSearchWorkspaceTool({ organizationId, database }),
    buildSearchCompanyContextTool({ organizationId }),
    ...buildWorkspaceTools({ organizationId, actorUserId, now, database }),
    ...buildAssessmentTools({ organizationId, actorUserId, database }),
    ...buildActionTools({ organizationId, actorUserId, threadId, now, database }),
  ];
}
