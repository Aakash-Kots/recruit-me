import { COPILOT_ENTITY_SEARCH_LIMIT_DEFAULT } from "@/lib/constants/copilot";
import { CopilotToolName } from "@/lib/enums/copilot";
import { defineTool } from "@/lib/helpers/copilot/define-tool";
import { searchWorkspaceInputSchema } from "@/lib/schemas";
import type { ToolDefinition } from "@/lib/types/ai";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { buildAssessmentTools } from "@/server/services/copilot/build-assessment-tools";
import { searchCopilotEntities } from "@/server/services/copilot/search-copilot-entities";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildCopilotToolsInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Every read-only tool the copilot model may call: workspace search, then the assessment tools. */
export function buildCopilotTools({
  organizationId,
  actorUserId,
  database = dbRead,
}: BuildCopilotToolsInput): ToolDefinition<CopilotToolName>[] {
  return [
    defineTool({
      name: CopilotToolName.SearchWorkspace,
      description:
        "Find this workspace's assessments, candidates and roles by name, most recently changed first. An assessment matches on its candidate's name or its brief's title. Use a match's id with the other tools; when several match, ask which one is meant.",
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
    ...buildAssessmentTools({ organizationId, actorUserId, database }),
  ];
}
