import { COPILOT_ENTITY_SEARCH_LIMIT_DEFAULT } from "@/lib/constants/copilot";
import { CopilotToolName } from "@/lib/enums/copilot";
import { defineTool } from "@/lib/helpers/copilot/define-tool";
import { searchWorkspaceInputSchema } from "@/lib/schemas";
import type { ToolDefinition } from "@/lib/types/ai";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { searchCopilotEntities } from "@/server/services/copilot/search-copilot-entities";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildSearchWorkspaceToolInput = {
  organizationId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Its own builder because it needs no thread, so it can be built without the
// proposal tools.
/** The tool that resolves a name to workspace records the other tools take an id of. */
export function buildSearchWorkspaceTool({
  organizationId,
  database = dbRead,
}: BuildSearchWorkspaceToolInput): ToolDefinition<CopilotToolName> {
  return defineTool({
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
  });
}
