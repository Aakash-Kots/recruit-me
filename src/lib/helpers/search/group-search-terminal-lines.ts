import {
  TerminalLineKind,
  TerminalLineScope,
} from "@/lib/enums/search-terminal";
import type {
  SearchRunView,
  SearchTerminalLine,
  SearchTerminalView,
} from "@/lib/types/search-terminal";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Fold one line that follows a prompt into that prompt's run. */
function attachToRun(
  run: SearchRunView,
  line: SearchTerminalLine,
): SearchRunView {
  switch (line.kind) {
    case TerminalLineKind.Prompt:
      return run;
    case TerminalLineKind.Intent:
      return { ...run, intent: line };
    case TerminalLineKind.Warn:
      return { ...run, warnings: [...run.warnings, line] };
    case TerminalLineKind.Result:
      return { ...run, results: [...run.results, line] };
    case TerminalLineKind.Empty:
      return { ...run, empty: line };
    case TerminalLineKind.Note:
      return { ...run, notes: [...run.notes, line] };
    case TerminalLineKind.Error:
      return { ...run, failure: line };
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The reducer keeps one chronological buffer so ids and `open N` stay simple;
// the page shows each run as boxes and command output as a separate log.
/** Split the terminal buffer into search runs and the command log. */
export function groupSearchTerminalLines(
  lines: SearchTerminalLine[],
): SearchTerminalView {
  return lines.reduce<SearchTerminalView>(
    (view, line) => {
      if (line.kind === TerminalLineKind.Prompt) {
        const run: SearchRunView = {
          id: line.id,
          rawQuery: line.rawQuery,
          intent: null,
          warnings: [],
          results: [],
          empty: null,
          failure: null,
          notes: [],
        };
        return { ...view, runs: [...view.runs, run] };
      }

      const isLogLine =
        line.kind === TerminalLineKind.Note ||
        line.kind === TerminalLineKind.Error;
      const currentRun = view.runs.at(-1);

      if (
        isLogLine &&
        (line.scope === TerminalLineScope.Command || currentRun === undefined)
      ) {
        return { ...view, commandLog: [...view.commandLog, line] };
      }
      if (currentRun === undefined) return view;

      return {
        ...view,
        runs: [...view.runs.slice(0, -1), attachToRun(currentRun, line)],
      };
    },
    { runs: [], commandLog: [] },
  );
}
