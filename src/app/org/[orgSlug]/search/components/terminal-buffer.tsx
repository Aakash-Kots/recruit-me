"use client";

import { CandidateCard } from "@/app/org/[orgSlug]/search/components/candidate-card";
import { CandidateCardReveal } from "@/app/org/[orgSlug]/search/components/candidate-card-reveal";
import { CandidateCardSkeletonList } from "@/app/org/[orgSlug]/search/components/candidate-card-skeleton";
import { SearchStatusLine } from "@/app/org/[orgSlug]/search/components/search-status-line";
import { TerminalLine } from "@/app/org/[orgSlug]/search/components/terminal-line";
import {
  SEARCH_CANDIDATE_SKELETON_COUNT,
  SEARCH_SKELETON_STAGES,
  SEARCH_TERMINAL_EXAMPLE_QUERIES,
} from "@/lib/constants/search-terminal";
import type { SearchStage } from "@/lib/enums/search-terminal";
import {
  SearchTerminalStatus,
  TerminalLineKind,
} from "@/lib/enums/search-terminal";
import type { SearchIntentDrop } from "@/lib/schemas";
import type { CandidateLeadSummary } from "@/lib/types/leads";
import type { ShortlistContext } from "@/lib/types/pipelines";
import type { SearchTerminalLine } from "@/lib/types/search-terminal";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TerminalBufferProps = {
  lines: SearchTerminalLine[];
  openLineIds: string[];
  status: SearchTerminalStatus;
  activeStage: SearchStage | null;
  /** The newest run, so the footer asks whether *it* has answered yet. */
  runIndex: number;
  drops: SearchIntentDrop[];
  searchRoute: string;
  viewerUserId: string;
  shortlist: ShortlistContext;
  onToggleDetails: (lineId: string) => void;
  onShortlist: (lineId: string, lead: CandidateLeadSummary) => void;
  onUseExample: (example: string) => void;
  onFocusPrompt: () => void;
};

type BootBannerProps = {
  onUseExample: (example: string) => void;
  onFocusPrompt: () => void;
};

type RunFooterProps = {
  status: SearchTerminalStatus;
  activeStage: SearchStage | null;
  /** True once this run has produced a card or said that it produced none. */
  hasSettledOutput: boolean;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function BootBanner({ onUseExample, onFocusPrompt }: BootBannerProps) {
  function handleUseExample(example: string) {
    onUseExample(example);
    onFocusPrompt();
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground text-pretty">
        recruit-me search — type a query and press enter, or `help` for commands.
      </p>
      <ul className="flex flex-col gap-1">
        {SEARCH_TERMINAL_EXAMPLE_QUERIES.map((example) => (
          <li key={example}>
            <button
              type="button"
              onClick={() => handleUseExample(example)}
              className="text-muted-foreground hover:text-foreground cursor-pointer text-left underline decoration-dotted underline-offset-4 transition-colors"
            >
              try: {example}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Everything about a run that is live rather than logged: it is below the
// buffer because that is where the next output lands, and it disappears
// entirely once the run settles.
function RunFooter({
  status,
  activeStage,
  hasSettledOutput,
}: RunFooterProps) {
  if (status !== SearchTerminalStatus.Streaming) return null;

  // Placeholders only from rerank onward, and only until real output arrives:
  // card-shaped outlines during "reading your query" would be promising people
  // we have not found yet.
  const showSkeletons =
    !hasSettledOutput &&
    activeStage !== null &&
    SEARCH_SKELETON_STAGES.includes(activeStage);

  return (
    <div className="flex flex-col gap-3 pt-2">
      <SearchStatusLine activeStage={activeStage} />
      {showSkeletons ? (
        <CandidateCardSkeletonList count={SEARCH_CANDIDATE_SKELETON_COUNT} />
      ) : null}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// One chronological buffer, not a log pane beside a results pane: cards are the
// tail of the log, which is the whole point of the layout. The split that
// assistive technology needs is made with a hidden live region instead, because
// splitting the DOM would break the chronology on screen.
/** The scroll buffer: every line and card of every run, in the order it happened. */
export function TerminalBuffer({
  lines,
  openLineIds,
  status,
  activeStage,
  runIndex,
  drops,
  searchRoute,
  viewerUserId,
  shortlist,
  onToggleDetails,
  onShortlist,
  onUseExample,
  onFocusPrompt,
}: TerminalBufferProps) {
  if (lines.length === 0 && status !== SearchTerminalStatus.Streaming) {
    return (
      <BootBanner onUseExample={onUseExample} onFocusPrompt={onFocusPrompt} />
    );
  }

  const resultCount = lines.filter(
    (line) => line.kind === TerminalLineKind.Result,
  ).length;
  // Scoped to the newest run: with an earlier search still on screen, its cards
  // would otherwise answer for a run that has not returned anything yet.
  const hasSettledOutput = lines.some(
    (line) =>
      (line.kind === TerminalLineKind.Result ||
        line.kind === TerminalLineKind.Empty) &&
      line.runIndex === runIndex,
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Announced once, rather than reading fifteen cards aloud. */}
      <div role="status" aria-live="polite" className="sr-only">
        {status === SearchTerminalStatus.Settled
          ? `Search complete. Found ${resultCount} ${resultCount === 1 ? "person" : "people"}.`
          : ""}
      </div>

      {/* Safari drops list semantics from a list with no marker, so the role
          has to be restated even though the element is already an ol. */}
      <ol
        role="list"
        aria-busy={status === SearchTerminalStatus.Streaming}
        className="flex list-none flex-col gap-1"
      >
        {lines.map((line) => (
          <li key={line.id}>
            {line.kind === TerminalLineKind.Result ? (
              // The motion wrapper sits inside the li, never between the ol and
              // it: a div in that position strips list semantics, which is the
              // thing the restated role above is defending.
              <CandidateCardReveal ordinal={line.ordinal}>
                <div className="py-2">
                  <CandidateCard
                    line={line}
                    isDetailsOpen={openLineIds.includes(line.id)}
                    isViewer={line.result.userId === viewerUserId}
                    shortlist={shortlist}
                    onToggleDetails={onToggleDetails}
                    onShortlist={onShortlist}
                  />
                </div>
              </CandidateCardReveal>
            ) : (
              <TerminalLine line={line} drops={drops} searchRoute={searchRoute} />
            )}
          </li>
        ))}
      </ol>

      <RunFooter
        status={status}
        activeStage={activeStage}
        hasSettledOutput={hasSettledOutput}
      />
    </div>
  );
}
