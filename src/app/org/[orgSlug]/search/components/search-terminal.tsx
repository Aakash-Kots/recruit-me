"use client";

import { useCallback, useReducer, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SearchCommandLog } from "@/app/org/[orgSlug]/search/components/search-command-log";
import { SearchCommandsBox } from "@/app/org/[orgSlug]/search/components/search-commands-box";
import { SearchQueryBar } from "@/app/org/[orgSlug]/search/components/search-query-bar";
import { SearchResultsView } from "@/app/org/[orgSlug]/search/components/search-results-view";
import { useEventStream } from "@/hooks/use-event-stream";
import {
  SearchTerminalCommand,
  SearchTerminalStatus,
  TerminalDispatchKind,
  TerminalInputKind,
} from "@/lib/enums/search-terminal";
import { buildSearchUrl } from "@/lib/helpers/search/build-search-url";
import { groupSearchTerminalLines } from "@/lib/helpers/search/group-search-terminal-lines";
import { parseSearchTerminalCommand } from "@/lib/helpers/search/parse-search-terminal-command";
import { reduceSearchTerminal } from "@/lib/helpers/search/reduce-search-terminal";
import {
  searchStreamMessageSchema,
  type SearchIntentDrop,
  type SearchStreamMessage,
} from "@/lib/schemas";
import type { EventStreamClientEvent } from "@/lib/types/event-stream";
import type { CandidateRoleSummary } from "@/lib/types/role-candidates";
import type { SendAssessmentContext } from "@/lib/types/roles";
import type {
  SearchTerminalLine,
  SearchTerminalState,
} from "@/lib/types/search-terminal";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchTerminalProps = {
  initialLines: SearchTerminalLine[];
  initialRunIndex: number;
  initialDraft: string;
  /** Non-null once the URL carries a query the server accepted. */
  pendingQuery: string | null;
  /** The endpoint to stream from, or null when there is nothing to run. */
  streamUrl: string | null;
  drops: SearchIntentDrop[];
  /** The workspace's search page, which every query and drop navigates within. */
  searchRoute: string;
  viewerUserId: string;
  sendAssessment: SendAssessmentContext;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Seed the reducer from what the server already rendered. */
function toInitialState({
  initialLines,
  initialRunIndex,
  initialDraft,
  pendingQuery,
}: SearchTerminalProps): SearchTerminalState {
  return {
    status:
      pendingQuery === null
        ? SearchTerminalStatus.Idle
        : SearchTerminalStatus.Streaming,
    lines: initialLines,
    draft: initialDraft,
    openLineIds: [],
    // Null even when a run is pending: the first Status frame is what says the
    // search started, and the shell cannot know a stage it has not seen.
    activeStage: null,
    runIndex: initialRunIndex,
  };
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The whole search surface: the query bar, the runs as boxes, and the commands aside. */
export function SearchTerminal(props: SearchTerminalProps) {
  const {
    pendingQuery,
    streamUrl,
    drops,
    searchRoute,
    viewerUserId,
    sendAssessment,
  } = props;

  const router = useRouter();
  const promptRef = useRef<HTMLInputElement | null>(null);
  const [state, dispatch] = useReducer(
    reduceSearchTerminal,
    props,
    toInitialState,
  );

  // Adjusting state during render rather than in an effect, which is the
  // documented way to react to a changed prop. The server already rendered the
  // first run's prompt line, so this only fires on later navigations.
  //
  // Keyed on streamUrl rather than on pendingQuery: dropping a filter changes
  // the drops and not the query, so a query-keyed guard would let the stream
  // re-run — it is keyed on the same URL — without ever beginning a run. The
  // second run would then reuse the first's ids and overwrite it in place.
  const [activeStreamUrl, setActiveStreamUrl] = useState(streamUrl);
  if (streamUrl !== activeStreamUrl) {
    setActiveStreamUrl(streamUrl);
    if (pendingQuery !== null) {
      dispatch({
        kind: TerminalDispatchKind.BeginRun,
        rawQuery: pendingQuery,
      });
    }
  }

  // Stable, so the stream is not torn down and re-opened on every keystroke —
  // which would re-run a paid pipeline each time.
  const handleStreamEvent = useCallback(
    (event: EventStreamClientEvent<SearchStreamMessage>) => {
      dispatch({ kind: TerminalDispatchKind.Stream, event });
    },
    [],
  );

  useEventStream({
    url: streamUrl,
    schema: searchStreamMessageSchema,
    onEvent: handleStreamEvent,
  });

  function handleSubmitInput(raw: string) {
    const input = parseSearchTerminalCommand(raw);

    if (input.kind === TerminalInputKind.Query) {
      // A new query is a new search, so filters struck off the previous one do
      // not silently follow it.
      router.push(
        buildSearchUrl({
          query: input.query,
          drops: [],
          route: searchRoute,
        }),
      );
      return;
    }

    if (input.action.command === SearchTerminalCommand.Drop) {
      dispatch({ kind: TerminalDispatchKind.Command, action: input.action });
      router.push(
        buildSearchUrl({
          query: pendingQuery ?? "",
          drops: [...drops, input.action.drop],
          route: searchRoute,
        }),
      );
      return;
    }

    dispatch({ kind: TerminalDispatchKind.Command, action: input.action });
  }

  function handleToggleEvidence(lineId: string) {
    dispatch({ kind: TerminalDispatchKind.ToggleEvidence, lineId });
  }

  function handleRoleCandidateAdded(lineId: string, roleCandidate: CandidateRoleSummary) {
    dispatch({ kind: TerminalDispatchKind.AddRoleCandidate, lineId, roleCandidate });
  }

  function handleUseExample(example: string) {
    dispatch({ kind: TerminalDispatchKind.Draft, draft: example });
    promptRef.current?.focus();
  }

  const { runs, commandLog } = groupSearchTerminalLines(state.lines);

  return (
    <div className="grid w-full gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="flex min-w-0 flex-col gap-4">
        <SearchQueryBar
          ref={promptRef}
          draft={state.draft}
          status={state.status}
          onDraftChange={(draft) =>
            dispatch({ kind: TerminalDispatchKind.Draft, draft })
          }
          onSubmit={handleSubmitInput}
        />

        <SearchCommandLog lines={commandLog} />

        <SearchResultsView
          runs={runs}
          status={state.status}
          activeStage={state.activeStage}
          drops={drops}
          searchRoute={searchRoute}
          openLineIds={state.openLineIds}
          viewerUserId={viewerUserId}
          sendAssessment={sendAssessment}
          onToggleEvidence={handleToggleEvidence}
          onRoleCandidateAdded={handleRoleCandidateAdded}
          onUseExample={handleUseExample}
        />
      </div>

      <aside>
        <SearchCommandsBox />
      </aside>
    </div>
  );
}
