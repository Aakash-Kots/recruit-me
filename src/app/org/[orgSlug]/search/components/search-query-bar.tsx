"use client";

import type { FormEvent, RefObject } from "react";
import { SEARCH_QUERY_MAX_CHARACTERS } from "@/lib/constants/search";
import { SEARCH_TERMINAL_COUNTER_VISIBLE_RATIO } from "@/lib/constants/search-terminal";
import { SearchTerminalStatus } from "@/lib/enums/search-terminal";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchQueryBarProps = {
  ref: RefObject<HTMLInputElement | null>;
  draft: string;
  status: SearchTerminalStatus;
  onDraftChange: (draft: string) => void;
  onSubmit: (raw: string) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Still a real input, so IME, selection, autofill and screen readers work; the
// box only frames it. Commands are typed here too, which is why it stays mono.
/** The query bar: runs a search, or a command, on Enter or the Search button. */
export function SearchQueryBar({
  ref,
  draft,
  status,
  onDraftChange,
  onSubmit,
}: SearchQueryBarProps) {
  const isStreaming = status === SearchTerminalStatus.Streaming;
  const isCounterVisible =
    draft.length >=
    SEARCH_QUERY_MAX_CHARACTERS * SEARCH_TERMINAL_COUNTER_VISIBLE_RATIO;

  function handleSubmitQuery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.trim().length === 0) return;
    onSubmit(draft);
  }

  return (
    <form onSubmit={handleSubmitQuery} className="flex items-stretch gap-2">
      <div className="border-input bg-background focus-within:border-ring focus-within:ring-ring/50 flex h-10 min-w-0 flex-1 items-center gap-2 rounded-md border px-3 font-mono text-sm shadow-xs focus-within:ring-[3px]">
        <span aria-hidden="true" className="text-muted-foreground shrink-0 select-none">
          &gt;
        </span>

        <label htmlFor="search-query-input" className="sr-only">
          Search query or command
        </label>
        <input
          id="search-query-input"
          ref={ref}
          value={draft}
          type="text"
          autoComplete="off"
          spellCheck={false}
          maxLength={SEARCH_QUERY_MAX_CHARACTERS}
          aria-describedby="search-query-commands"
          placeholder={
            isStreaming ? "running…" : "describe who you are looking for"
          }
          onChange={(event) => onDraftChange(event.target.value)}
          className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent outline-none"
        />

        {isCounterVisible ? (
          <span className="text-muted-foreground shrink-0 text-xs">
            {draft.length}/{SEARCH_QUERY_MAX_CHARACTERS}
          </span>
        ) : null}

        <kbd
          aria-hidden="true"
          className="border-border text-muted-foreground hidden shrink-0 rounded-sm border px-1.5 text-xs sm:inline"
        >
          ↵
        </kbd>
      </div>

      <PrimaryCtaButton type="submit" className="h-10 cursor-pointer">
        Search
      </PrimaryCtaButton>

      <p id="search-query-commands" className="sr-only">
        Type a search, or a command: open N to expand a result, close N to
        collapse it, drop lang=go to remove a filter, clear to reset, help to
        list commands.
      </p>
    </form>
  );
}
