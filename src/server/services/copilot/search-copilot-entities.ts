import { COPILOT_ENTITY_SEARCH_LIMIT_MAX } from "@/lib/constants/copilot";
import { CopilotEntityKind } from "@/lib/enums/copilot";
import type { CopilotEntitySearchResults } from "@/lib/types/copilot";
import type { DbOrTransaction } from "@/server/db/client";
import { findCopilotEntities } from "@/server/services/copilot/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchCopilotEntitiesInput = {
  organizationId: string;
  query: string;
  /** The kinds to search; null searches every kind. */
  kinds: readonly CopilotEntityKind[] | null;
  limit: number;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Each kind is fetched up to the full limit, then merged by recency and cut, so a
// busy kind cannot crowd a quieter one out before the merge sees it.
/** The workspace's records whose names match a query, most recently changed first. */
export async function searchCopilotEntities({
  organizationId,
  query,
  kinds,
  limit,
  database,
}: SearchCopilotEntitiesInput): Promise<CopilotEntitySearchResults> {
  const boundedLimit = Math.min(Math.max(limit, 1), COPILOT_ENTITY_SEARCH_LIMIT_MAX);
  const searchedKinds = [...new Set(kinds ?? Object.values(CopilotEntityKind))];
  const perKind = await Promise.all(
    searchedKinds.map((kind) =>
      findCopilotEntities({
        organizationId,
        kind,
        filter: { query },
        limit: boundedLimit,
        database,
      }),
    ),
  );
  const matches = perKind
    .flat()
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, boundedLimit)
    .map(({ updatedAt: _updatedAt, ...entity }) => entity);
  return { matches };
}
