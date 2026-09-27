import { readReasoningLineKey } from "@/lib/helpers/assessment-evals/read-reasoning-line-key";
import type {
  GroupReasoningChunksIntoWindowsInput,
  ReasoningWindow,
  ReasoningWindowGroup,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// A whole chunk, or one slice of a chunk too long for a window on its own.
type WindowPiece = {
  lines: string[];
  continuesTurn: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LINE_SEPARATOR = "\n";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The characters a run of lines takes once joined, with a separator after each. */
function measureLines(lines: readonly string[]): number {
  return lines.reduce((total, line) => total + line.length + LINE_SEPARATOR.length, 0);
}

/** Split lines greedily into runs that each fit the budget, never splitting a line. */
function splitLinesToFit(lines: readonly string[], maxChars: number): string[][] {
  return lines.reduce<string[][]>((runs, line) => {
    const current = runs.at(-1);
    return current !== undefined &&
      measureLines(current) + line.length + LINE_SEPARATOR.length <= maxChars
      ? [...runs.slice(0, -1), [...current, line]]
      : [...runs, [line]];
  }, []);
}

/** Pack pieces greedily, in order, into windows that each fit the budget. */
function packPieces(pieces: readonly WindowPiece[], maxChars: number): WindowPiece[] {
  return pieces.reduce<WindowPiece[]>((windows, piece) => {
    const current = windows.at(-1);
    return current !== undefined &&
      measureLines(current.lines) + measureLines(piece.lines) <= maxChars
      ? [...windows.slice(0, -1), { ...current, lines: [...current.lines, ...piece.lines] }]
      : [...windows, piece];
  }, []);
}

/** The key a packed run of lines opens with. */
function readPieceKey(piece: WindowPiece | undefined): string | null {
  const firstLine = piece?.lines[0];
  return firstLine === undefined ? null : readReasoningLineKey(firstLine);
}

/** A packed run of lines as the window a digest call reads, linked to the run after it. */
function toReasoningWindow(
  piece: WindowPiece,
  index: number,
  pieces: readonly WindowPiece[],
): ReasoningWindow {
  return {
    key: readPieceKey(piece) ?? "",
    text: piece.lines.join(LINE_SEPARATOR),
    shownKeys: new Set(piece.lines.map(readReasoningLineKey)),
    continuesTurn: piece.continuesTurn,
    nextKey: readPieceKey(pieces[index + 1]),
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Whole turns are packed so a window rarely cuts one; windows are linked before the
// cap trims, so a kept window ends where the next began, omitted or not.
/** Group a session's chunks into windows under the size cap, keeping every line up to the window cap. */
export function groupReasoningChunksIntoWindows({
  chunks,
  windowMaxChars,
  maxWindows,
}: GroupReasoningChunksIntoWindowsInput): ReasoningWindowGroup {
  const pieces = chunks.flatMap<WindowPiece>((chunk) =>
    splitLinesToFit(chunk.text.split(LINE_SEPARATOR), windowMaxChars).map((lines, index) => ({
      lines,
      continuesTurn: index > 0,
    })),
  );
  const windows = packPieces(pieces, windowMaxChars).map(toReasoningWindow);
  if (windows.length <= maxWindows) return { windows, omittedWindowCount: 0 };

  // Past the cap the middle goes, as the session's brief and its wrap-up say the most.
  const headCount = Math.ceil(maxWindows / 2);
  const tailCount = maxWindows - headCount;
  return {
    windows: [...windows.slice(0, headCount), ...windows.slice(windows.length - tailCount)],
    omittedWindowCount: windows.length - maxWindows,
  };
}
