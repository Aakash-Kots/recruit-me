import { COPILOT_ENTITY_SEARCH_LIMIT_DEFAULT } from "@/lib/constants/copilot";
import { CopilotToolName } from "@/lib/enums/copilot";
import { defineTool } from "@/lib/helpers/copilot/define-tool";
import { searchWorkspaceInputSchema } from "@/lib/schemas";
import type { ToolDefinition } from "@/lib/types/ai";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { buildActionTools } from "@/server/services/copilot/build-action-tools";
import { buildAssessmentTools } from "@/server/services/copilot/build-assessment-tools";
import { buildWorkspaceTools } from "@/server/services/copilot/build-workspace-tools";
import { searchCopilotEntities } from "@/server/services/copilot/search-copilot-entities";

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

/** Every tool the copilot model may call: search, the workspace and assessment reads, then the proposals. */
export function buildCopilotTools({
  organizationId,
  actorUserId,
  threadId,
  now,
  database = dbRead,
}: BuildCopilotToolsInput): ToolDefinition<CopilotToolName>[] {
  return [
    defineTool({
      name: CopilotToolName.SearchWorkspace,
      description:
        "Find this workspace's assessments, candidates, roles, role candidates and role assessments by name, most recently changed first. An assessment matches on its candidate's name or its title, a role candidate on its candidate's name, and a role assessment on its title. Use a match's id with the other tools; when several match, ask which one is meant.",
      inputSchema: searchWorkspaceInputSchema,
      execute: (input) =>
        searchCopilotEntities({
          organizationId,
          query: input.query,
          kinds: input.kinds,
          limit: input.limit ?? COPILOT_ENTITY_SEARCH_LIMIT_DEFAULT,
          database,
        }),
    }),
    ...buildWorkspaceTools({ organizationId, actorUserId, now, database }),
    ...buildAssessmentTools({ organizationId, actorUserId, database }),
    ...buildActionTools({ organizationId, actorUserId, threadId, now, database }),
  ];
}
