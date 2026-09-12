import { readFile, stat } from "node:fs/promises";
import {
  WORKBENCH_DIFF_MAX_FILES,
  WORKBENCH_READ_FILE_MAX_BYTES,
} from "@/lib/constants/workbench";
import { DiffFileStatus } from "@/lib/enums/workbench";
import { isIgnoredDiffPath } from "@/lib/helpers/workbench/is-ignored-diff-path";
import type { DiffFileSummary } from "@/lib/schemas";
import { runGit, runGitRaw } from "../git/run-git.ts";
import { toSafeWorktreePath } from "./git-safety.ts";
import { hasNulByte } from "./detect-binary.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SummarizeDiffInput = {
  worktreePath: string;
  baselineSha: string | null;
};

/** The changed-file list against a resolved baseline, and whether it hit its cap. */
export type SummarizeDiffResult = {
  baselineSha: string | null;
  files: DiffFileSummary[];
  truncated: boolean;
};

type NumstatEntry = {
  additions: number | null;
  deletions: number | null;
  isBinary: boolean;
};

type NameStatusEntry = {
  status: DiffFileStatus;
  path: string;
  oldPath: string | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function splitNul(raw: string): string[] {
  return raw.split("\u0000");
}

function toStatus(letter: string): DiffFileStatus {
  if (letter === "A") return DiffFileStatus.Added;
  if (letter === "D") return DiffFileStatus.Deleted;
  if (letter === "R" || letter === "C") return DiffFileStatus.Renamed;
  return DiffFileStatus.Modified;
}

function countLines(content: string): number {
  if (content === "") return 0;
  return content.split("\n").length - (content.endsWith("\n") ? 1 : 0);
}

// The `-z` numstat record is `added␉deleted␉path`, except a rename splits its two
// paths into their own NUL fields, so the counts token ends bare and two follow.
function parseNumstat(raw: string): Map<string, NumstatEntry> {
  const tokens = splitNul(raw);
  const entries = new Map<string, NumstatEntry>();

  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token === undefined || token === "") {
      index += 1;
      continue;
    }

    const parts = token.split("\t");
    const added = parts[0] ?? "";
    const deleted = parts[1] ?? "";
    const rest = parts.slice(2).join("\t");

    let path: string;
    if (rest === "") {
      path = tokens[index + 2] ?? "";
      index += 3;
    } else {
      path = rest;
      index += 1;
    }

    const isBinary = added === "-" || deleted === "-";
    entries.set(path, {
      additions: isBinary ? null : Number(added),
      deletions: isBinary ? null : Number(deleted),
      isBinary,
    });
  }

  return entries;
}

// `--name-status -z` emits a status token then its path, save for renames and
// copies, whose score token is followed by both the old path and the new one.
function parseNameStatus(raw: string): NameStatusEntry[] {
  const tokens = splitNul(raw).filter((token) => token !== "");
  const entries: NameStatusEntry[] = [];

  let index = 0;
  while (index < tokens.length) {
    const statusToken = tokens[index];
    if (statusToken === undefined) break;
    const letter = statusToken.charAt(0);

    if (letter === "R" || letter === "C") {
      entries.push({
        status: toStatus(letter),
        path: tokens[index + 2] ?? "",
        oldPath: tokens[index + 1] ?? null,
      });
      index += 3;
    } else {
      entries.push({
        status: toStatus(letter),
        path: tokens[index + 1] ?? "",
        oldPath: null,
      });
      index += 2;
    }
  }

  return entries;
}

// An untracked file is wholly new, so its whole content is the addition; a file
// larger than the editor ceiling or holding a NUL is reported without counts.
async function summarizeUntracked(
  worktreePath: string,
  path: string,
): Promise<DiffFileSummary> {
  const base: DiffFileSummary = {
    path,
    status: DiffFileStatus.Added,
    oldPath: null,
    additions: null,
    deletions: 0,
    isBinary: false,
  };

  try {
    const absolute = toSafeWorktreePath({ worktreePath, relativePath: path });
    const stats = await stat(absolute);
    if (stats.size > WORKBENCH_READ_FILE_MAX_BYTES) return base;

    const bytes = await readFile(absolute);
    if (hasNulByte(bytes)) return { ...base, deletions: null, isBinary: true };
    return { ...base, additions: countLines(bytes.toString("utf8")) };
  } catch {
    return base;
  }
}

// Baseline first, then the first commit when a repository has none configured, so
// a fresh clone still diffs against something rather than reporting no changes.
async function resolveBaseline(
  worktreePath: string,
  baselineSha: string | null,
): Promise<string | null> {
  if (baselineSha !== null) return baselineSha;
  try {
    const out = await runGit({
      args: ["rev-list", "--max-parents=0", "HEAD"],
      cwd: worktreePath,
    });
    return out.split("\n")[0] ?? null;
  } catch {
    return null;
  }
}

// /////////////////////////////////////////////
/* Summary */
// /////////////////////////////////////////////

// The authoritative diff: committed and working-tree changes come from git keyed
// on the new path, untracked files are folded in, and the ignore list prunes both.
/** Summarize a worktree's changes against its diff baseline, capped and sorted. */
export async function summarizeDiff({
  worktreePath,
  baselineSha,
}: SummarizeDiffInput): Promise<SummarizeDiffResult> {
  const base = await resolveBaseline(worktreePath, baselineSha);

  const tracked: DiffFileSummary[] = [];
  if (base !== null) {
    const [numstatRaw, nameStatusRaw] = await Promise.all([
      runGitRaw({
        args: ["diff", "--numstat", "-M", "-z", base, "--"],
        cwd: worktreePath,
      }),
      runGitRaw({
        args: ["diff", "--name-status", "-M", "-z", base, "--"],
        cwd: worktreePath,
      }),
    ]);

    const counts = parseNumstat(numstatRaw);
    for (const entry of parseNameStatus(nameStatusRaw)) {
      const count = counts.get(entry.path);
      tracked.push({
        path: entry.path,
        status: entry.status,
        oldPath: entry.oldPath,
        additions: count?.additions ?? null,
        deletions: count?.deletions ?? null,
        isBinary: count?.isBinary ?? false,
      });
    }
  }

  const untrackedRaw = await runGitRaw({
    args: ["ls-files", "--others", "--exclude-standard", "-z"],
    cwd: worktreePath,
  });
  const untracked = await Promise.all(
    splitNul(untrackedRaw)
      .filter((path) => path !== "")
      .map((path) => summarizeUntracked(worktreePath, path)),
  );

  const all = [...tracked, ...untracked]
    .filter((file) => !isIgnoredDiffPath(file.path))
    .sort((left, right) => left.path.localeCompare(right.path));
  const truncated = all.length > WORKBENCH_DIFF_MAX_FILES;
  const files = truncated ? all.slice(0, WORKBENCH_DIFF_MAX_FILES) : all;

  return { baselineSha: base, files, truncated };
}
