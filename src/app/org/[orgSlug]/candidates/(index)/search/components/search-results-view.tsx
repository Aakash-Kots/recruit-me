"use client";

import {
  CaretRight,
  MagnifyingGlass,
  Warning,
  WarningCircle,
} from "@phosphor-icons/react";
import { useState } from "react";
import { SearchIntentRow } from "@/app/org/[orgSlug]/candidates/(index)/search/components/search-intent-row";
import { SearchResultRow } from "@/app/org/[orgSlug]/candidates/(index)/search/components/search-result-row";
import { SearchRunLine } from "@/app/org/[orgSlug]/candidates/(index)/search/components/search-run-line";
import { SearchScoreLegend } from "@/app/org/[orgSlug]/candidates/(index)/search/components/search-score-bar";
import {
  SEARCH_CANDIDATE_SKELETON_COUNT,
  SEARCH_SKELETON_STAGES,
  SEARCH_TERMINAL_EXAMPLE_QUERIES,
} from "@/lib/constants/search-terminal";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import type { SearchStage } from "@/lib/enums/search-terminal";
import { SearchTerminalStatus } from "@/lib/enums/search-terminal";
import { StatusTone } from "@/lib/enums/status";
import { cn } from "@/lib/helpers/common/cn";
import type { SearchIntentDrop } from "@/lib/schemas";
import type { CandidateLeadSummary } from "@/lib/types/leads";
import type { ShortlistContext } from "@/lib/types/roles";
import type { SearchRunView } from "@/lib/types/search-terminal";
import { Button } from "@/shadcn-components/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";
import { AlertBanner } from "@/shared-components/alert-banner";
import { EmptyState } from "@/shared-components/empty-state";
import { ListBox, ListBoxFooter } from "@/shared-components/list-box";
import { SkeletonRows } from "@/shared-components/skeleton-rows";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchRowActions = {
  openLineIds: string[];
  viewerUserId: string;
  shortlist: ShortlistContext;
  onToggleEvidence: (lineId: string) => void;
  onShortlist: (lineId: string, lead: CandidateLeadSummary) => void;
};

type SearchResultsViewProps = SearchRowActions & {
  runs: SearchRunView[];
  status: SearchTerminalStatus;
  activeStage: SearchStage | null;
  drops: SearchIntentDrop[];
  searchRoute: string;
  onUseExample: (example: string) => void;
};

type SearchBootStateProps = {
  onUseExample: (example: string) => void;
};

type SearchRunResultsProps = SearchRowActions & {
  run: SearchRunView;
};

type SearchCurrentRunProps = SearchRowActions & {
  run: SearchRunView;
  status: SearchTerminalStatus;
  activeStage: SearchStage | null;
  drops: SearchIntentDrop[];
  searchRoute: string;
};

type SearchEarlierRunProps = SearchRowActions & {
  run: SearchRunView;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function SearchBootState({ onUseExample }: SearchBootStateProps) {
  return (
    <EmptyState
      placement={EmptyStatePlacement.Standalone}
      icon={MagnifyingGlass}
      title="Search for candidates"
      description="Describe who you're looking for in plain language, or type help to list the commands."
      action={
        <div className="flex flex-col items-center gap-1.5">
          {SEARCH_TERMINAL_EXAMPLE_QUERIES.map((example) => (
            <Button
              key={example}
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onUseExample(example)}
              className="text-muted-foreground h-auto cursor-pointer py-1 text-left font-mono text-xs whitespace-normal"
            >
              try: {example}
            </Button>
          ))}
        </div>
      }
    />
  );
}

/** One run's warnings, failure, rows, and settled notes, shared by the current and earlier runs. */
function SearchRunResults({ run, ...rowActions }: SearchRunResultsProps) {
  return (
    <>
      {run.warnings.map((warning) => (
        <AlertBanner key={warning.id} tone={StatusTone.Amber} icon={Warning}>
          {warning.text}
        </AlertBanner>
      ))}

      {run.failure === null ? null : (
        <AlertBanner tone={StatusTone.Red} icon={WarningCircle}>
          {run.failure.text}
        </AlertBanner>
      )}

      {run.results.length > 0 ? (
        <div className="flex flex-col gap-2">
          <ListBox>
            {/* Safari drops list semantics from an unmarked list, so the role is restated. */}
            <ol role="list" className="divide-border list-none divide-y">
              {run.results.map((line) => (
                <li key={line.id}>
                  <SearchResultRow
                    line={line}
                    isEvidenceOpen={rowActions.openLineIds.includes(line.id)}
                    isViewer={line.result.userId === rowActions.viewerUserId}
                    shortlist={rowActions.shortlist}
                    onToggleEvidence={rowActions.onToggleEvidence}
                    onShortlist={rowActions.onShortlist}
                  />
                </li>
              ))}
            </ol>
            {run.notes.length > 0 ? (
              <ListBoxFooter>
                {run.notes.map((note) => (
                  <p key={note.id} className="text-pretty">
                    {note.text}
                  </p>
                ))}
              </ListBoxFooter>
            ) : null}
          </ListBox>
          <SearchScoreLegend />
        </div>
      ) : null}

      {run.empty === null ? null : (
        <EmptyState
          placement={EmptyStatePlacement.Standalone}
          icon={MagnifyingGlass}
          title="Nobody matched"
          description={run.empty.text}
          action={
            run.empty.hint === null ? undefined : (
              <p className="text-muted-foreground text-sm">
                Try <code className="bg-muted rounded-sm px-1.5 py-0.5 font-mono text-xs">{run.empty.hint}</code>
              </p>
            )
          }
        />
      )}
    </>
  );
}

function SearchCurrentRun({
  run,
  status,
  activeStage,
  drops,
  searchRoute,
  ...rowActions
}: SearchCurrentRunProps) {
  const isStreaming = status === SearchTerminalStatus.Streaming;
  // Placeholders only from rerank on, and only until real output lands: rows
  // during "reading your query" would promise people nobody has found yet.
  const showSkeletons =
    isStreaming &&
    run.results.length === 0 &&
    run.empty === null &&
    activeStage !== null &&
    SEARCH_SKELETON_STAGES.includes(activeStage);

  return (
    <section aria-label="Current search" className="flex flex-col gap-3">
      <p className="font-mono text-sm text-pretty">
        <span aria-hidden className="text-muted-foreground">
          &gt;{" "}
        </span>
        {run.rawQuery}
      </p>

      {run.intent === null ? null : (
        <SearchIntentRow line={run.intent} drops={drops} searchRoute={searchRoute} />
      )}

      {isStreaming ? (
        <SearchRunLine isStreaming activeStage={activeStage} />
      ) : status === SearchTerminalStatus.Settled && run.empty === null ? (
        <SearchRunLine isStreaming={false} resultCount={run.results.length} />
      ) : null}

      {showSkeletons ? (
        <SkeletonRows
          rowCount={SEARCH_CANDIDATE_SKELETON_COUNT}
          hasAvatar
          hasTrailingLabel
          hasHeader={false}
        />
      ) : null}

      <SearchRunResults run={run} {...rowActions} />
    </section>
  );
}

// Re-expanding reads the rows the reducer already holds, so it never re-runs a paid search.
function SearchEarlierRun({ run, ...rowActions }: SearchEarlierRunProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen} className="flex flex-col gap-2">
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-auto w-full cursor-pointer justify-start gap-2 py-1.5 text-left font-normal whitespace-normal"
        >
          <CaretRight
            aria-hidden
            className={cn("size-3.5 shrink-0 transition-transform", isOpen && "rotate-90")}
          />
          <span className="min-w-0 flex-1 truncate font-mono text-xs">{run.rawQuery}</span>
          <span className="text-muted-foreground shrink-0 text-xs">
            {run.results.length} {run.results.length === 1 ? "result" : "results"}
          </span>
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-3 pb-2">
        <SearchRunResults run={run} {...rowActions} />
      </CollapsibleContent>
    </Collapsible>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The newest search as boxes, earlier searches collapsed beneath it, or the boot state. */
export function SearchResultsView({
  runs,
  status,
  activeStage,
  drops,
  searchRoute,
  onUseExample,
  ...rowActions
}: SearchResultsViewProps) {
  const currentRun = runs.at(-1);
  const earlierRuns = runs.slice(0, -1).reverse();

  // A rejected query leaves a prompt with nothing to show; its error is in the command log.
  const hasCurrentRunOutput =
    currentRun !== undefined &&
    (status === SearchTerminalStatus.Streaming ||
      currentRun.intent !== null ||
      currentRun.results.length > 0 ||
      currentRun.empty !== null ||
      currentRun.failure !== null ||
      currentRun.warnings.length > 0);

  const currentResultCount = currentRun?.results.length ?? 0;

  return (
    <div className="flex flex-col gap-6">
      {/* Announced once, rather than reading every row aloud. */}
      <div role="status" aria-live="polite" className="sr-only">
        {status === SearchTerminalStatus.Settled && currentRun !== undefined
          ? `Search complete. Found ${currentResultCount} ${currentResultCount === 1 ? "person" : "people"}.`
          : ""}
      </div>

      {currentRun === undefined ? <SearchBootState onUseExample={onUseExample} /> : null}

      {currentRun !== undefined && hasCurrentRunOutput ? (
        <SearchCurrentRun
          run={currentRun}
          status={status}
          activeStage={activeStage}
          drops={drops}
          searchRoute={searchRoute}
          {...rowActions}
        />
      ) : null}

      {earlierRuns.length > 0 ? (
        <section aria-labelledby="earlier-searches-heading" className="flex flex-col gap-1">
          <h2
            id="earlier-searches-heading"
            className="text-muted-foreground text-xs font-medium tracking-wide uppercase"
          >
            Earlier searches
          </h2>
          {earlierRuns.map((run) => (
            <SearchEarlierRun key={run.id} run={run} {...rowActions} />
          ))}
        </section>
      ) : null}
    </div>
  );
}
