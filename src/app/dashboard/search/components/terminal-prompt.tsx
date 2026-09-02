"use client";

import type { RefObject } from "react";
import { TerminalCaret } from "@/app/dashboard/search/components/terminal-caret";
import { SEARCH_QUERY_MAX_CHARACTERS } from "@/lib/constants/search";
import { SEARCH_TERMINAL_COUNTER_VISIBLE_RATIO } from "@/lib/constants/search-terminal";
import { SearchTerminalStatus } from "@/lib/enums/search-terminal";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TerminalPromptProps = {
  ref: RefObject<HTMLInputElement | null>;
  draft: string;
  status: SearchTerminalStatus;
  onDraftChange: (draft: string) => void;
  onSubmit: (raw: string) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A real input, not a hidden field mirrored into styled spans. Mirroring is the
// canonical fake-terminal mistake: it breaks IME composition, selection,
// autofill, mobile keyboards, and every assistive technology at once.
/** The command line. Runs a search, or a command, on Enter. */
export function TerminalPrompt({
  ref,
  draft,
  status,
  onDraftChange,
  onSubmit,
}: TerminalPromptProps) {
  const isStreaming = status === SearchTerminalStatus.Streaming;

  function handleSubmitPrompt(event: React.FormEvent) {
    event.preventDefault();
    if (draft.trim().length === 0) return;
    onSubmit(draft);
  }

  // Permanent chrome is noise in a terminal, so the counter only appears once
  // the cap is close enough to matter.
  const isCounterVisible =
    draft.length >=
    SEARCH_QUERY_MAX_CHARACTERS * SEARCH_TERMINAL_COUNTER_VISIBLE_RATIO;

  return (
    <form
      onSubmit={handleSubmitPrompt}
      className="border-border/60 flex items-baseline gap-[1ch] border-t pt-3"
    >
      <span aria-hidden="true" className="text-primary shrink-0 select-none">
        ❯
      </span>

      <label htmlFor="search-terminal-prompt" className="sr-only">
        Search query or command
      </label>
      <input
        id="search-terminal-prompt"
        ref={ref}
        value={draft}
        type="text"
        autoComplete="off"
        spellCheck={false}
        maxLength={SEARCH_QUERY_MAX_CHARACTERS}
        aria-describedby="search-terminal-commands"
        placeholder={
          isStreaming ? "running…" : "describe who you are looking for"
        }
        onChange={(event) => onDraftChange(event.target.value)}
        className="placeholder:text-muted-foreground/60 min-w-0 flex-1 bg-transparent outline-none"
      />

      {isCounterVisible ? (
        <span className="text-muted-foreground shrink-0 text-xs">
          {draft.length}/{SEARCH_QUERY_MAX_CHARACTERS}
        </span>
      ) : null}

      <TerminalCaret isBlinking={!isStreaming} />

      <p id="search-terminal-commands" className="sr-only">
        Type a search, or a command: open N to expand a result, close N to
        collapse it, drop lang=go to remove a filter, clear to reset, help to
        list commands.
      </p>
    </form>
  );
}
