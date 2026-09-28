import {
  SEARCH_TERMINAL_COMMAND_HELP,
  SEARCH_TERMINAL_FACET_FLAGS,
} from "@/lib/constants/search-terminal";
import { ClaimVerdict } from "@/lib/enums/claims";
import { EventStreamClientEventKind } from "@/lib/enums/event-stream";
import {
  SearchIntentFacet,
  SearchStreamEvent,
  SearchTerminalCommand,
  SearchTerminalStatus,
  TerminalDispatchKind,
  TerminalLineKind,
  TerminalLineScope,
} from "@/lib/enums/search-terminal";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { SearchIntent, SearchStreamMessage } from "@/lib/schemas";
import type {
  SearchTerminalDispatch,
  SearchTerminalLine,
  SearchTerminalState,
  TerminalResultLine,
} from "@/lib/types/search-terminal";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Ids are derived from the run and the line's position rather than generated,
// because a reducer that calls randomUUID produces different output for the
// same input and cannot be replayed or reasoned about.
/** Build a stable id for the next line appended to a run. */
function toLineId(state: SearchTerminalState, suffix: string): string {
  return `${state.runIndex}:${suffix}:${state.lines.length}`;
}

/** Append lines to the buffer without touching anything else. */
function append(
  state: SearchTerminalState,
  lines: SearchTerminalLine[],
): SearchTerminalState {
  return { ...state, lines: [...state.lines, ...lines] };
}

/** The query the newest run echoed, which is the one its tokens belong to. */
function findCurrentQuery(state: SearchTerminalState): string {
  const line = state.lines.findLast(
    (candidate) => candidate.kind === TerminalLineKind.Prompt,
  );
  return line?.kind === TerminalLineKind.Prompt ? line.rawQuery : "";
}

/** The parsed intent of the run currently on screen, if it has arrived. */
function findCurrentIntent(state: SearchTerminalState): SearchIntent | null {
  const line = state.lines.findLast(
    (candidate) => candidate.kind === TerminalLineKind.Intent,
  );
  return line?.kind === TerminalLineKind.Intent ? line.intent : null;
}

// Points at the misparse rather than at the corpus: locations and years are
// parsed but never filtered on, so they are the likeliest reason a recruiter is
// staring at zero results wondering whether we have anybody at all.
/** Suggest the drop most likely to be suppressing results, if there is one. */
function toEmptyHint(intent: SearchIntent | null): string | null {
  if (intent === null) return null;

  const location = intent.locations[0];
  if (location !== undefined) {
    return `drop ${SEARCH_TERMINAL_FACET_FLAGS[SearchIntentFacet.Location]}="${location}"`;
  }
  if (intent.minYearsExperience !== null) {
    return `drop ${SEARCH_TERMINAL_FACET_FLAGS[SearchIntentFacet.MinYears]}=${intent.minYearsExperience}`;
  }

  const language = intent.languages[0];
  return language === undefined
    ? null
    : `drop ${SEARCH_TERMINAL_FACET_FLAGS[SearchIntentFacet.Language]}=${language}`;
}

/** Every result the run currently on screen has produced so far. */
function findRunResults(state: SearchTerminalState): TerminalResultLine[] {
  return state.lines.filter(
    (line): line is TerminalResultLine =>
      line.kind === TerminalLineKind.Result && line.runIndex === state.runIndex,
  );
}

// Spliced in above the cards rather than appended below them: the count is what
// a reader wants before scanning, and holding it in the buffer rather than in
// the status line is what stops a second search from erasing the first's.
/** Put a headline count and, where it is needed, its footnote around one run. */
function closeRun(state: SearchTerminalState): SearchTerminalState {
  const results = findRunResults(state);
  if (results.length === 0) return state;

  // Both ids below are derived from runIndex alone, so closing the same run
  // twice would splice a second line under a key React is already using.
  const summaryId = `${state.runIndex}:summary`;
  if (state.lines.some((line) => line.id === summaryId)) return state;

  const firstResultIndex = state.lines.findIndex(
    (line) =>
      line.kind === TerminalLineKind.Result && line.runIndex === state.runIndex,
  );
  const summary: SearchTerminalLine = {
    id: summaryId,
    kind: TerminalLineKind.Note,
    // pluralize cannot produce "people", and extending it for one caller would
    // put an irregular-noun table in a two-line helper.
    text: `Found ${results.length} ${results.length === 1 ? "person" : "people"}.`,
    scope: TerminalLineScope.Run,
  };

  // One footnote per run, not one per card: "Couldn't check" is the common
  // verdict for a strong senior candidate, and repeating the explanation beside
  // every one of them would make the gap look like the finding.
  const hasUnsupported = results.some((line) =>
    line.result.claimVerdicts.some(
      (verdict) => verdict.verdict === ClaimVerdict.Unsupported,
    ),
  );

  return {
    ...state,
    lines: [
      ...state.lines.slice(0, firstResultIndex),
      summary,
      ...state.lines.slice(firstResultIndex),
      ...(hasUnsupported
        ? [
            {
              id: `${state.runIndex}:unsupported-note`,
              kind: TerminalLineKind.Note,
              text: '"Couldn\'t check" means we found nothing either way — most professional work lives in private repositories. It is not counted against anyone.',
              scope: TerminalLineScope.Run,
            } satisfies SearchTerminalLine,
          ]
        : []),
    ],
  };
}

/** Fold one validated stream message into the buffer. */
function reduceStreamMessage(
  state: SearchTerminalState,
  message: SearchStreamMessage,
): SearchTerminalState {
  switch (message.event) {
    // Held beside the buffer rather than in it: four sentences printed in
    // sequence would be the pipeline log again, under new copy.
    case SearchStreamEvent.Status:
      return { ...state, activeStage: message.stage };

    case SearchStreamEvent.Intent:
      return append(state, [
        {
          id: toLineId(state, "intent"),
          kind: TerminalLineKind.Intent,
          intent: message.intent,
          // Read back off this run's echoed prompt, so a token can link to the
          // same search minus one filter without threading it through the wire.
          rawQuery: findCurrentQuery(state),
          isCached: message.isCached,
        },
      ]);

    case SearchStreamEvent.Warn:
      return append(state, [
        {
          id: toLineId(state, "warn"),
          kind: TerminalLineKind.Warn,
          text: message.text,
        },
      ]);

    // Keyed on the person rather than on buffer position, so a re-sent frame
    // replaces its card rather than duplicating it, and the ordinal is the
    // server's rank rather than a count of frames that have arrived.
    case SearchStreamEvent.Result: {
      const id = `${state.runIndex}:result:${message.result.candidateProfileId}`;
      const line: TerminalResultLine = {
        id,
        kind: TerminalLineKind.Result,
        ordinal: message.ordinal,
        runIndex: state.runIndex,
        result: message.result,
        roleCandidates: message.roleCandidates,
      };

      return state.lines.some((existing) => existing.id === id)
        ? {
            ...state,
            lines: state.lines.map((existing) =>
              existing.id === id ? line : existing,
            ),
          }
        : append(state, [line]);
    }

    case SearchStreamEvent.Empty: {
      // The two causes look identical on the page and are completely different
      // problems, so the empty state has to say which one this is.
      const hasChunkHits = message.vectorHitCount + message.fullTextHitCount > 0;
      return append(state, [
        {
          id: toLineId(state, "empty"),
          kind: TerminalLineKind.Empty,
          runIndex: state.runIndex,
          text: hasChunkHits
            ? `${pluralize(message.vectorHitCount + message.fullTextHitCount, "chunk")} matched, but no profile survived hydration — try a broader query.`
            : "No chunks matched. If this is a fresh database, nobody has opted into search yet.",
          hint: hasChunkHits ? toEmptyHint(findCurrentIntent(state)) : null,
        },
      ]);
    }

    case SearchStreamEvent.Failed:
      return append({ ...state, status: SearchTerminalStatus.Failed }, [
        {
          id: toLineId(state, "error"),
          kind: TerminalLineKind.Error,
          text: message.message,
          stage: message.stage,
          scope: TerminalLineScope.Run,
        },
      ]);
  }
}

/** Add or remove one result's expansion, addressed by its line id. */
function toggleEvidence(
  state: SearchTerminalState,
  lineId: string,
): SearchTerminalState {
  return {
    ...state,
    openLineIds: state.openLineIds.includes(lineId)
      ? state.openLineIds.filter((id) => id !== lineId)
      : [...state.openLineIds, lineId],
  };
}

/** Apply a command that does not need the network. */
function reduceCommand(
  state: SearchTerminalState,
  dispatch: Extract<
    SearchTerminalDispatch,
    { kind: TerminalDispatchKind.Command }
  >,
): SearchTerminalState {
  const { action } = dispatch;

  switch (action.command) {
    case SearchTerminalCommand.Clear:
      return {
        ...state,
        lines: [],
        openLineIds: [],
        draft: "",
        activeStage: null,
      };

    case SearchTerminalCommand.Help:
      return append({ ...state, draft: "" }, [
        {
          id: toLineId(state, "help"),
          kind: TerminalLineKind.Note,
          text: SEARCH_TERMINAL_COMMAND_HELP.join("\n"),
          scope: TerminalLineScope.Command,
        },
      ]);

    case SearchTerminalCommand.Open:
    case SearchTerminalCommand.Close: {
      // Scoped to the newest run: with earlier searches still on screen, the
      // same ordinal exists several times and only the latest one is meant.
      const target = state.lines.find(
        (line): line is TerminalResultLine =>
          line.kind === TerminalLineKind.Result &&
          line.runIndex === state.runIndex &&
          line.ordinal === action.ordinal,
      );

      if (target === undefined) {
        return append({ ...state, draft: "" }, [
          {
            id: toLineId(state, "error"),
            kind: TerminalLineKind.Error,
            text: `there is no result ${action.ordinal} to open.`,
            stage: null,
            scope: TerminalLineScope.Command,
          },
        ]);
      }

      const isOpen = state.openLineIds.includes(target.id);
      const shouldOpen = action.command === SearchTerminalCommand.Open;
      const settled = { ...state, draft: "" };

      // `open` on something already open is a no-op rather than a toggle, so
      // repeating a command never undoes what it just did.
      return isOpen === shouldOpen ? settled : toggleEvidence(settled, target.id);
    }

    // Removing a filter is a navigation, so the run that follows arrives
    // through BeginRun rather than by mutating the intent already on screen.
    case SearchTerminalCommand.Drop:
      return { ...state, draft: "" };
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Advance the terminal by one event, command, or keystroke. */
export function reduceSearchTerminal(
  state: SearchTerminalState,
  dispatch: SearchTerminalDispatch,
): SearchTerminalState {
  switch (dispatch.kind) {
    case TerminalDispatchKind.Draft:
      return { ...state, draft: dispatch.draft };

    case TerminalDispatchKind.BeginRun: {
      const runIndex = state.runIndex + 1;
      return {
        ...state,
        runIndex,
        draft: "",
        // Null rather than Understand: the first Status frame is what says the
        // search actually started, and guessing it would be the one fabricated
        // moment in a log that is otherwise all real boundaries.
        activeStage: null,
        status: SearchTerminalStatus.Streaming,
        lines: [
          ...state.lines,
          {
            id: `${runIndex}:prompt`,
            kind: TerminalLineKind.Prompt,
            rawQuery: dispatch.rawQuery,
          },
        ],
      };
    }

    case TerminalDispatchKind.Command:
      return reduceCommand(state, dispatch);

    case TerminalDispatchKind.ToggleEvidence:
      return toggleEvidence(state, dispatch.lineId);

    // Set on the line the card was rendered from rather than refetched. Sending
    // to a role that already holds them reuses that role candidate, so it is replaced.
    case TerminalDispatchKind.AddRoleCandidate:
      return {
        ...state,
        lines: state.lines.map((line) =>
          line.id === dispatch.lineId && line.kind === TerminalLineKind.Result
            ? {
                ...line,
                roleCandidates: line.roleCandidates.some(
                  (roleCandidate) => roleCandidate.roleCandidateId === dispatch.roleCandidate.roleCandidateId,
                )
                  ? line.roleCandidates.map((roleCandidate) =>
                      roleCandidate.roleCandidateId === dispatch.roleCandidate.roleCandidateId ? dispatch.roleCandidate : roleCandidate,
                    )
                  : [...line.roleCandidates, dispatch.roleCandidate],
              }
            : line,
        ),
      };

    case TerminalDispatchKind.Stream: {
      const { event } = dispatch;

      if (event.kind === EventStreamClientEventKind.Message) {
        return reduceStreamMessage(state, event.data);
      }

      // Clearing activeStage is what takes the status line off the page: a
      // sentence still saying "sorting the closest matches…" after the stream
      // has ended is worse than no sentence at all.
      if (event.kind === EventStreamClientEventKind.Completed) {
        return closeRun({
          ...state,
          activeStage: null,
          status:
            state.status === SearchTerminalStatus.Failed
              ? state.status
              : SearchTerminalStatus.Settled,
        });
      }

      return append(
        { ...state, activeStage: null, status: SearchTerminalStatus.Failed },
        [
          {
            id: toLineId(state, "error"),
            kind: TerminalLineKind.Error,
            text: `${event.message} Press enter to re-run.`,
            stage: null,
            scope: TerminalLineScope.Run,
          },
        ],
      );
    }
  }
}
