import { parsePatch } from "diff";
import { HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION } from "@/lib/constants/harness";
import { CodeEditOrigin, CodeEditStatus } from "@/lib/enums/harness";
import { isSameEditPath } from "@/lib/helpers/harness/is-same-edit-path";
import { isSensitiveFilePath } from "@/lib/helpers/harness/is-sensitive-file-path";
import type {
  AgentEditRetentionRow,
  AgentEditRetentionSummary,
  SummarizeAgentEditRetentionInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The agent's surviving added lines on one path, as a multiset of line content.
type AgentLinePool = {
  path: string;
  counts: Map<string, number>;
};

type PatchHunkLines = {
  added: string[];
  removed: string[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LANDED_STATUSES: ReadonlySet<CodeEditStatus> = new Set([
  CodeEditStatus.Applied,
  CodeEditStatus.Modified,
]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Each hunk's added and removed line content, without the diff markers. */
function toHunkLines(patch: string): PatchHunkLines[] {
  if (patch.trim() === "") return [];
  return parsePatch(patch).flatMap((file) =>
    file.hunks.map((hunk) => ({
      added: hunk.lines.filter((line) => line.startsWith("+")).map((line) => line.slice(1)),
      removed: hunk.lines.filter((line) => line.startsWith("-")).map((line) => line.slice(1)),
    })),
  );
}

// Either side can be the hook-relative one, so the match is tried both ways.
function isSamePathEitherWay(left: string, right: string): boolean {
  return isSameEditPath(left, right) || isSameEditPath(right, left);
}

/** Take one copy of a removed line out of the first matching pool; whether one was there. */
function consumeAgentLine(pools: AgentLinePool[], path: string, line: string): boolean {
  const pool = pools.find(
    (candidate) =>
      isSamePathEitherWay(candidate.path, path) && (candidate.counts.get(line) ?? 0) > 0,
  );
  if (pool === undefined) return false;
  pool.counts.set(line, (pool.counts.get(line) ?? 0) - 1);
  return true;
}

function toEmptyStatusCounts(): Record<CodeEditStatus, number> {
  return {
    [CodeEditStatus.Proposed]: 0,
    [CodeEditStatus.Applied]: 0,
    [CodeEditStatus.Modified]: 0,
    [CodeEditStatus.Rejected]: 0,
    [CodeEditStatus.Failed]: 0,
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Lines are matched as a multiset per path, as snapshot subtraction does, and a
// later edit of any origin counts, so an agent rewriting its own output is a rewrite.
/** Summarize how much of what the agent wrote was kept, rewritten or reverted by later edits. */
export function summarizeAgentEditRetention({
  rows,
  disclosureVersion,
}: SummarizeAgentEditRetentionInput): AgentEditRetentionSummary {
  const ordered = rows
    .map((row, index) => ({ row, index }))
    .toSorted(
      (left, right) =>
        left.row.occurredAt.getTime() - right.row.occurredAt.getTime() ||
        left.index - right.index,
    )
    .map(({ row }): AgentEditRetentionRow => row);

  const statusCounts = toEmptyStatusCounts();
  const pools: AgentLinePool[] = [];
  let rewrittenLines = 0;
  let revertedLines = 0;
  let unknownLines = 0;

  for (const row of ordered) {
    const isAgentTool = row.origin === CodeEditOrigin.AgentTool;
    if (isAgentTool) statusCounts[row.status] += 1;
    if (!LANDED_STATUSES.has(row.status)) continue;

    if (row.patchTruncated || isSensitiveFilePath(row.path)) {
      if (isAgentTool) unknownLines += row.linesAdded;
      continue;
    }

    const hunks = toHunkLines(row.patch);
    for (const hunk of hunks) {
      const consumed = hunk.removed.filter((line) =>
        consumeAgentLine(pools, row.path, line),
      ).length;
      if (hunk.added.length > 0) rewrittenLines += consumed;
      else revertedLines += consumed;
    }

    if (isAgentTool) {
      const counts = new Map<string, number>();
      for (const line of hunks.flatMap((hunk) => hunk.added)) {
        counts.set(line, (counts.get(line) ?? 0) + 1);
      }
      pools.push({ path: row.path, counts });
    }
  }

  return {
    statusCounts,
    keptLines: pools
      .flatMap((pool) => [...pool.counts.values()])
      .reduce((total, count) => total + count, 0),
    rewrittenLines,
    revertedLines,
    unknownLines,
    humanRowsCaptured: disclosureVersion >= HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION,
  };
}
