import { parsePatch } from "diff";
import { CodeChangeOrigin, CodeChangeStatus } from "@/lib/enums/capture";
import { isSameEditPath } from "@/lib/helpers/harness/is-same-edit-path";
import { isSensitiveFilePath } from "@/lib/helpers/harness/is-sensitive-file-path";
import type { CodeChangeRow } from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// One agent change's surviving added lines, as a multiset of line content.
type AgentLinePool = {
  changeId: string;
  path: string;
  counts: Map<string, number>;
};

type PatchHunkLines = {
  added: string[];
  removed: string[];
};

type ConsumeAgentLineInput = {
  pools: readonly AgentLinePool[];
  path: string;
  line: string;
};

// What later changes did to one agent change's lines.
type LineFate = {
  rewritten: number;
  reverted: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LANDED_STATUSES: ReadonlySet<CodeChangeStatus> = new Set([
  CodeChangeStatus.Applied,
  CodeChangeStatus.Modified,
]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toHunkLines(patch: string): PatchHunkLines[] {
  if (patch.trim() === "") return [];
  return parsePatch(patch).flatMap((file) =>
    file.hunks.map((hunk) => ({
      added: hunk.lines
        .filter((line) => line.startsWith("+"))
        .map((line) => line.slice(1)),
      removed: hunk.lines
        .filter((line) => line.startsWith("-"))
        .map((line) => line.slice(1)),
    })),
  );
}

// Either side can be the hook-relative one, so the match is tried both ways.
function isSamePathEitherWay(left: string, right: string): boolean {
  return isSameEditPath(left, right) || isSameEditPath(right, left);
}

/** Take one copy of a removed line out of the earliest matching pool; the change it came from. */
function consumeAgentLine({
  pools,
  path,
  line,
}: ConsumeAgentLineInput): string | null {
  const pool = pools.find(
    (candidate) =>
      isSamePathEitherWay(candidate.path, path) &&
      (candidate.counts.get(line) ?? 0) > 0,
  );
  if (pool === undefined) return null;
  pool.counts.set(line, (pool.counts.get(line) ?? 0) - 1);
  return pool.changeId;
}

function isRetentionKnown(change: CodeChangeRow): boolean {
  return !change.patchTruncated && !isSensitiveFilePath(change.path);
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Copied from src/lib/helpers/assessment-evals/summarize-agent-edit-retention.ts; PR 6 deletes the original.
// Lines match as a multiset per path, and a later change of any origin counts, so
// an agent rewriting its own output is a rewrite; each count lands on its change.
/** Stamp each landed agent change with how many of its lines were kept, rewritten or reverted. */
export function applyEditRetention(
  changes: readonly CodeChangeRow[],
): CodeChangeRow[] {
  const ordered = changes.toSorted(
    (left, right) =>
      (left.resolvedAt ?? left.proposedAt ?? new Date(0)).getTime() -
        (right.resolvedAt ?? right.proposedAt ?? new Date(0)).getTime() ||
      (left.id < right.id ? -1 : 1),
  );
  const pools: AgentLinePool[] = [];
  const fates = new Map<string, LineFate>();

  for (const change of ordered) {
    if (!LANDED_STATUSES.has(change.status) || !isRetentionKnown(change)) {
      continue;
    }
    const hunks = toHunkLines(change.patch);
    for (const hunk of hunks) {
      for (const line of hunk.removed) {
        const changeId = consumeAgentLine({ pools, path: change.path, line });
        if (changeId === null) continue;
        const fate = fates.get(changeId) ?? { rewritten: 0, reverted: 0 };
        fates.set(
          changeId,
          hunk.added.length > 0
            ? { ...fate, rewritten: fate.rewritten + 1 }
            : { ...fate, reverted: fate.reverted + 1 },
        );
      }
    }
    if (change.origin === CodeChangeOrigin.AgentTool) {
      const counts = new Map<string, number>();
      for (const line of hunks.flatMap((hunk) => hunk.added)) {
        counts.set(line, (counts.get(line) ?? 0) + 1);
      }
      pools.push({ changeId: change.id, path: change.path, counts });
    }
  }

  return changes.map((change) => {
    const pool = pools.find(({ changeId }) => changeId === change.id);
    if (!pool) return change;
    const fate = fates.get(change.id) ?? { rewritten: 0, reverted: 0 };
    return {
      ...change,
      keptLines: [...pool.counts.values()].reduce(
        (total, count) => total + count,
        0,
      ),
      rewrittenLines: fate.rewritten,
      revertedLines: fate.reverted,
    };
  });
}
