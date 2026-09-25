import { CopilotEntityKind } from "@/lib/enums/copilot";
import type { CopilotEntity, CopilotEntityRef } from "@/lib/schemas";
import type { DbOrTransaction } from "@/server/db/client";
import { findCopilotEntities } from "@/server/services/copilot/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveCopilotFocusInput = {
  organizationId: string;
  refs: readonly CopilotEntityRef[];
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The lookup key one ref or entity is matched on. */
function toRefKey(ref: CopilotEntityRef): string {
  return `${ref.kind}:${ref.id}`;
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Refs arrive from a URL or a client frame, so any the workspace does not own are
// dropped silently, and every label is read from the database, never the caller.
/** The workspace's records behind a list of refs, deduped and in the order given. */
export async function resolveCopilotFocus({
  organizationId,
  refs,
  database,
}: ResolveCopilotFocusInput): Promise<CopilotEntity[]> {
  const found = await Promise.all(
    Object.values(CopilotEntityKind).map((kind) => {
      const ids = [
        ...new Set(refs.filter((ref) => ref.kind === kind).map((ref) => ref.id)),
      ];
      if (ids.length === 0) return [];
      return findCopilotEntities({
        organizationId,
        kind,
        filter: { ids },
        limit: ids.length,
        database,
      });
    }),
  );
  const byKey = new Map(
    found
      .flat()
      .map(({ updatedAt: _updatedAt, ...entity }) => [toRefKey(entity), entity]),
  );
  const uniqueKeys = [...new Set(refs.map(toRefKey))];
  return uniqueKeys.flatMap((key) => {
    const entity = byKey.get(key);
    return entity === undefined ? [] : [entity];
  });
}
