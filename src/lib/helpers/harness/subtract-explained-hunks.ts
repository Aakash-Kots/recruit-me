import type {
  ExplainingCodeEdit,
  SnapshotFileDiff,
  UnexplainedFileDiff,
} from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SubtractExplainedHunksInput = {
  files: SnapshotFileDiff[];
  /** The agent-tool edits that landed on the same worktree inside the window. */
  explainingEdits: ExplainingCodeEdit[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function isChangedLine(line: string): boolean {
  return line.startsWith("+") || line.startsWith("-");
}

// An agent-tool path is relative to the hook's working directory, which can sit
// below the repository root the snapshot's paths are relative to.
function isSamePath(snapshotPath: string, editPath: string): boolean {
  return snapshotPath === editPath || snapshotPath.endsWith(`/${editPath}`);
}

// A stored agent patch is one file's diff, so every changed line after the first
// hunk header is content; before it, `---` and `+++` are the file headers.
function toChangedLines(patch: string): string[] {
  const lines = patch.split("\n");
  const firstHunk = lines.findIndex((line) => line.startsWith("@@"));
  return firstHunk === -1 ? [] : lines.slice(firstHunk).filter(isChangedLine);
}

function toLineCounts(lines: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  return counts;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Lines are matched as a multiset, so a line the agent wrote once explains one
// copy of it and a second, hand-typed copy still counts. A hunk goes only when
// every changed line in it is explained; a surviving hunk is kept verbatim.
/** Take the agent's own edits out of a snapshot window's diff, leaving what else changed. */
export function subtractExplainedHunks({
  files,
  explainingEdits,
}: SubtractExplainedHunksInput): UnexplainedFileDiff[] {
  return files.flatMap((file) => {
    const available = toLineCounts(
      explainingEdits
        .filter(
          (edit) =>
            isSamePath(file.path, edit.path) ||
            (file.previousPath !== null && isSamePath(file.previousPath, edit.path)),
        )
        .flatMap((edit) => toChangedLines(edit.patch)),
    );

    const survivors = file.hunks.flatMap((hunk) => {
      const unexplained = hunk.lines.filter(isChangedLine).filter((line) => {
        const remaining = available.get(line) ?? 0;
        if (remaining === 0) return true;
        available.set(line, remaining - 1);
        return false;
      });
      return unexplained.length === 0 ? [] : [{ hunk, unexplained }];
    });
    if (survivors.length === 0) return [];

    const unexplainedLines = survivors.flatMap((survivor) => survivor.unexplained);
    return [
      {
        ...file,
        hunks: survivors.map((survivor) => survivor.hunk),
        linesAdded: unexplainedLines.filter((line) => line.startsWith("+")).length,
        linesRemoved: unexplainedLines.filter((line) => line.startsWith("-")).length,
      },
    ];
  });
}
