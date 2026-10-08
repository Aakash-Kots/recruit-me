import {
  CAPTURE_AGENT_CODE_CHANGE_ORIGINS,
  CAPTURE_LANDED_CODE_CHANGE_STATUSES,
} from "@/lib/constants/capture";
import { EVAL_INCIDENT_ATTRIBUTION_MAJORITY } from "@/lib/constants/eval-incidents";
import { CodeChangeOrigin } from "@/lib/enums/capture";
import { CaptureEvidenceKeyKind } from "@/lib/enums/capture-query";
import { EvalLineAuthor } from "@/lib/enums/eval-incidents";
import {
  compareCodeChangeOrder,
  isPatchReadable,
  toPatchHunkLines,
} from "@/lib/helpers/capture-projector/code-change-patches";
import { isSamePathEitherWay } from "@/lib/helpers/capture-projector/is-same-path-either-way";
import { toCaptureKey } from "@/lib/helpers/capture-query/capture-evidence-key";
import type { HeadLineCounts } from "@/lib/schemas";
import type { CodeChangeRow } from "@/lib/types/capture";
import type {
  AttributeHeadLinesInput,
  HeadLineEntry,
  HeadLineOwner,
  HeadLinePool,
  HeadLineWalk,
  HeadStarterFile,
  IssueLineAttribution,
  LandedCodeChange,
  LineConsumption,
  ToLandedCodeChangesInput,
  WalkHeadLinesInput,
} from "@/lib/types/eval-incidents";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ConsumeHeadLineInput = {
  pool: HeadLinePool;
  line: string;
};

type RecordConsumptionInput = {
  consumptions: Map<string, LineConsumption>;
  changeId: string;
  removedBy: CodeChangeRow;
  isRewrite: boolean;
};

type ToAuthorInput = {
  counts: HeadLineCounts;
};

type MajorityChangeInput = {
  claimed: readonly HeadLineEntry[];
  owner: HeadLineOwner;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const OWNERS: readonly HeadLineOwner[] = [
  EvalLineAuthor.Agent,
  EvalLineAuthor.Candidate,
  EvalLineAuthor.Unknown,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Unattributed and untracked lines are never the candidate's: unknown is never low.
/** Who a change's origin makes the owner of the lines it added. */
function toHeadLineOwner(origin: CodeChangeOrigin): HeadLineOwner {
  if (CAPTURE_AGENT_CODE_CHANGE_ORIGINS.has(origin))
    return EvalLineAuthor.Agent;
  if (origin === CodeChangeOrigin.Human) return EvalLineAuthor.Candidate;
  return EvalLineAuthor.Unknown;
}

// The latest entry, not the earliest: a removed line most likely undoes the
// most recent write of that text.
/** Take the latest entry of a removed line out of its path's pool; the change that added it. */
function consumeHeadLine({ pool, line }: ConsumeHeadLineInput): string | null {
  const index = pool.entries.findLastIndex((entry) => entry.line === line);
  if (index === -1) return null;
  const [entry] = pool.entries.splice(index, 1);
  return entry?.change.id ?? null;
}

function recordConsumption({
  consumptions,
  changeId,
  removedBy,
  isRewrite,
}: RecordConsumptionInput): void {
  const key = `${changeId}\u0000${removedBy.id}\u0000${isRewrite}`;
  const existing = consumptions.get(key);
  consumptions.set(key, {
    changeId,
    removedBy,
    count: (existing?.count ?? 0) + 1,
    isRewrite,
  });
}

// Starter lines sit outside the majority, so a 3-line agent bug cited inside a
// 30-line starter block is still the agent's.
function toAuthor({ counts }: ToAuthorInput): EvalLineAuthor {
  const owned = OWNERS.reduce((total, owner) => total + counts[owner], 0);
  if (owned === 0) {
    return counts[EvalLineAuthor.Starter] > 0
      ? EvalLineAuthor.Starter
      : EvalLineAuthor.Unknown;
  }
  return (
    OWNERS.find(
      (owner) => counts[owner] / owned >= EVAL_INCIDENT_ATTRIBUTION_MAJORITY,
    ) ?? EvalLineAuthor.Mixed
  );
}

/** The change that wrote most of one owner's claimed lines, ties to the lower id. */
function toMajorityChange({
  claimed,
  owner,
}: MajorityChangeInput): CodeChangeRow | null {
  const tally = new Map<string, { change: CodeChangeRow; count: number }>();
  for (const entry of claimed) {
    if (entry.owner !== owner) continue;
    const existing = tally.get(entry.change.id);
    tally.set(entry.change.id, {
      change: entry.change,
      count: (existing?.count ?? 0) + 1,
    });
  }
  const [top] = [...tally.values()].toSorted(
    (left, right) =>
      right.count - left.count || (left.change.id < right.change.id ? -1 : 1),
  );
  return top?.change ?? null;
}

// Ordered as applyEditRetention orders them, so both walks agree on who came first.
/** A record's landed changes in time order, each with its hunks or null when its patch is unknown. */
export function toLandedCodeChanges({
  codeChanges,
  bodies,
}: ToLandedCodeChangesInput): LandedCodeChange[] {
  return codeChanges
    .filter((change) => CAPTURE_LANDED_CODE_CHANGE_STATUSES.has(change.status))
    .toSorted(compareCodeChangeOrder)
    .map((change) => {
      const patch = isPatchReadable(change)
        ? bodies.get(change.patchSha256)
        : undefined;
      return {
        change,
        hunks: patch === undefined ? null : toPatchHunkLines(patch),
      };
    });
}

// Every landed origin owns lines here, unlike applyEditRetention, which pools agent
// edits only and keeps counts rather than owners. Lines match after trimming trailing
// whitespace; an unreadable patch pushes nothing, so its lines fall through to unknown.
/** Walk landed changes in order into who last added each line still at the head. */
export function walkHeadLines({
  landedChanges,
  bodies,
}: WalkHeadLinesInput): HeadLineWalk {
  const pools: HeadLinePool[] = [];
  const starterFiles: HeadStarterFile[] = [];
  const consumptions = new Map<string, LineConsumption>();

  for (const { change, hunks } of landedChanges) {
    if (
      !starterFiles.some((file) => isSamePathEitherWay(file.path, change.path))
    ) {
      starterFiles.push({
        path: change.path,
        content:
          change.beforeSha256 === null
            ? null
            : (bodies.get(change.beforeSha256) ?? null),
      });
    }
    if (hunks === null) continue;

    const existingPool = pools.find((candidate) =>
      isSamePathEitherWay(candidate.path, change.path),
    );
    const pool = existingPool ?? { path: change.path, entries: [] };
    if (existingPool === undefined) pools.push(pool);

    for (const hunk of hunks) {
      for (const removed of hunk.removed) {
        const changeId = consumeHeadLine({ pool, line: removed.trimEnd() });
        if (changeId === null) continue;
        recordConsumption({
          consumptions,
          changeId,
          removedBy: change,
          isRewrite: hunk.added.length > 0,
        });
      }
    }
    const owner = toHeadLineOwner(change.origin);
    for (const added of hunks.flatMap((hunk) => hunk.added)) {
      pool.entries.push({ line: added.trimEnd(), owner, change });
    }
  }

  return { pools, starterFiles, consumptions: [...consumptions.values()] };
}

// Several citations are attributed over the union of their lines. Identical lines
// claim a path's pool entries in the order they were added.
/** Who put a Code issue's cited lines at the head, by the majority of its non-starter lines. */
export function attributeHeadLines({
  walk,
  citations,
}: AttributeHeadLinesInput): IssueLineAttribution {
  const counts: HeadLineCounts = {
    [EvalLineAuthor.Agent]: 0,
    [EvalLineAuthor.Candidate]: 0,
    [EvalLineAuthor.Starter]: 0,
    [EvalLineAuthor.Unknown]: 0,
  };
  const claimed: HeadLineEntry[] = [];

  for (const citation of citations) {
    const pool = walk.pools.find((candidate) =>
      isSamePathEitherWay(candidate.path, citation.path),
    );
    const starter = walk.starterFiles.find((file) =>
      isSamePathEitherWay(file.path, citation.path),
    );
    const starterLines = new Set(
      starter?.content?.split("\n").map((line) => line.trimEnd()) ?? [],
    );
    for (const headLine of citation.headLines) {
      const line = headLine.trimEnd();
      if (line.trim() === "") continue;
      const entry = pool?.entries.find(
        (candidate) => candidate.line === line && !claimed.includes(candidate),
      );
      if (entry !== undefined) {
        claimed.push(entry);
        counts[entry.owner] += 1;
      } else if (starterLines.has(line)) {
        counts[EvalLineAuthor.Starter] += 1;
      } else {
        counts[EvalLineAuthor.Unknown] += 1;
      }
    }
  }

  const author = toAuthor({ counts });
  const majorityChange =
    author === EvalLineAuthor.Starter
      ? null
      : toMajorityChange({
          claimed,
          owner:
            author === EvalLineAuthor.Mixed ? EvalLineAuthor.Agent : author,
        });

  return {
    attribution: {
      author,
      lineCounts: counts,
      changeKey:
        majorityChange === null
          ? null
          : toCaptureKey({
              kind: CaptureEvidenceKeyKind.Change,
              id: majorityChange.id,
            }),
      turnKey:
        majorityChange?.turnId == null
          ? null
          : toCaptureKey({
              kind: CaptureEvidenceKeyKind.Event,
              id: majorityChange.turnId,
            }),
      attributionBasis: majorityChange?.attributionBasis ?? null,
      hasUnknownLines: counts[EvalLineAuthor.Unknown] > 0,
    },
    majorityChange,
  };
}
