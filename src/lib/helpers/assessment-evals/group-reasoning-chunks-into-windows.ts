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

// Every slice line opens with its `[key] `, and a line holds no newline, so a
// line's key is read straight off its front.
/** The evidence key a rendered slice line opens with. */
function readLineKey(line: string): string {
  return line.slice(1, line.indexOf("] "));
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

/** A packed run of lines as the window a digest call reads. */
function toReasoningWindow(piece: WindowPiece): ReasoningWindow {
  return {
    key: readLineKey(piece.lines[0] ?? ""),
    text: piece.lines.join(LINE_SEPARATOR),
    shownKeys: new Set(piece.lines.map(readLineKey)),
    continuesTurn: piece.continuesTurn,
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Whole chunks, each about one prompt's turn, are packed together so a window
// rarely cuts a turn; a turn too long for any window is split at line breaks.
// Nothing is dropped unless the session outgrows the window cap.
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
