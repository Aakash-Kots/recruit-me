import {
  COPILOT_MENTION_KINDS,
  COPILOT_MENTION_RESULT_LIMIT,
} from "@/lib/constants/copilot";
import type { CopilotMentionSearchResults } from "@/lib/types/copilot";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { findCopilotEntities } from "@/server/services/copilot/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchCopilotMentionsInput = {
  organizationId: string;
  userId: string;
  query: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Each kind keeps its own cap rather than sharing one merged by recency, as
// `search_workspace` does, so a busy kind cannot crowd the picker's other groups out.
// An empty query matches every row, which opens the picker on each kind's latest.
/** The workspace's mentionable records matching a query, grouped by kind in picker order. */
export async function searchCopilotMentions({
  organizationId,
  userId,
  query,
  database = dbRead,
}: SearchCopilotMentionsInput): Promise<CopilotMentionSearchResults> {
  await assertOrganizationMember({ organizationId, userId, database });

  const groups = await Promise.all(
    COPILOT_MENTION_KINDS.map(async (kind) => {
      const found = await findCopilotEntities({
        organizationId,
        kind,
        filter: { query },
        limit: COPILOT_MENTION_RESULT_LIMIT,
        database,
      });
      return {
        kind,
        matches: found.map(({ updatedAt: _updatedAt, ...entity }) => entity),
      };
    }),
  );
  return { groups: groups.filter((group) => group.matches.length > 0) };
}
