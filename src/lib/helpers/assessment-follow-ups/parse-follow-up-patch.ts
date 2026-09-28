import { parsePatch, type StructuredPatch } from "diff";
import { FollowUpDiffLineKind } from "@/lib/enums/assessment-follow-ups";
import { toGitDiffPath } from "@/lib/helpers/common/to-git-diff-path";
import type {
  FollowUpDiff,
  FollowUpDiffFile,
  FollowUpDiffLine,
  ParseFollowUpPatchInput,
} from "@/lib/types/assessment-follow-ups";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadFileSection = {
  files: StructuredPatch[];
  /** Changed lines in a section that failed to parse, so it can't be shown. */
  unreadableLineCount: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FILE_HEADER_START = /^(?=diff --git )/m;

// "\ No newline at end of file" has no entry, so it is dropped rather than shown.
const LINE_KIND_BY_PREFIX: Record<string, FollowUpDiffLineKind> = {
  "+": FollowUpDiffLineKind.Added,
  "-": FollowUpDiffLineKind.Removed,
  " ": FollowUpDiffLineKind.Context,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The capture cuts a patch at its byte cap with no marker, and a hunk whose line
// count is off throws, so each file is read alone and a bad one drops only itself.
function readFileSection(section: string): ReadFileSection {
  try {
    return { files: parsePatch(section), unreadableLineCount: 0 };
  } catch {
    const firstHunkAt = section.indexOf("\n@@");
    const changedLines =
      firstHunkAt < 0
        ? []
        : section
            .slice(firstHunkAt)
            .split("\n")
            .filter((line) => line.startsWith("+") || line.startsWith("-"));
    return { files: [], unreadableLineCount: changedLines.length };
  }
}

function toDiffLines(rawLines: readonly string[]): FollowUpDiffLine[] {
  return rawLines.flatMap((rawLine) => {
    const kind = LINE_KIND_BY_PREFIX[rawLine.charAt(0)];
    return kind === undefined ? [] : [{ kind, text: rawLine.slice(1) }];
  });
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Lines past the budget are counted, not kept, so a patch near the byte cap never
// rides whole into the page; each file's +/- counts still cover every line.
/** A follow-up's stored `git diff` as files and hunks, cut to a rendered-line budget. */
export function parseFollowUpPatch({
  patch,
  maxRenderedLines,
}: ParseFollowUpPatchInput): FollowUpDiff {
  if (patch.trim() === "") return { files: [], hiddenLineCount: 0 };

  const sections = patch
    .split(FILE_HEADER_START)
    .filter((section) => section.trim() !== "")
    .map(readFileSection);
  let unspentLineBudget = maxRenderedLines;
  let hiddenLineCount = sections.reduce(
    (total, section) => total + section.unreadableLineCount,
    0,
  );

  const files = sections.flatMap((section) => section.files).flatMap((file): FollowUpDiffFile[] => {
    const previousPath = toGitDiffPath(file.oldFileName);
    const newPath = toGitDiffPath(file.newFileName);
    const path = newPath ?? previousPath;
    if (path === null) return [];

    const hunks = file.hunks.map((hunk) => ({
      oldStart: hunk.oldStart,
      newStart: hunk.newStart,
      lines: toDiffLines(hunk.lines),
    }));
    const allLines = hunks.flatMap((hunk) => hunk.lines);
    const shownHunks = hunks.flatMap((hunk) => {
      const shownLines = hunk.lines.slice(0, unspentLineBudget);
      unspentLineBudget -= shownLines.length;
      hiddenLineCount += hunk.lines.length - shownLines.length;
      return shownLines.length === 0 ? [] : [{ ...hunk, lines: shownLines }];
    });

    return [
      {
        path,
        previousPath:
          previousPath !== null && previousPath !== path ? previousPath : null,
        additions: allLines.filter(
          (line) => line.kind === FollowUpDiffLineKind.Added,
        ).length,
        deletions: allLines.filter(
          (line) => line.kind === FollowUpDiffLineKind.Removed,
        ).length,
        isBinary: file.isBinary === true,
        hunks: shownHunks,
      },
    ];
  });

  return { files, hiddenLineCount };
}
