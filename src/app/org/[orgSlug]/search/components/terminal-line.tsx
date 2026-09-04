"use client";

import { TerminalIntentLine } from "@/app/org/[orgSlug]/search/components/terminal-intent-line";
import { TerminalLineKind } from "@/lib/enums/search-terminal";
import type { SearchIntentDrop } from "@/lib/schemas";
import type {
  SearchTerminalLine,
  TerminalResultLine,
} from "@/lib/types/search-terminal";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Results are rendered by their own component: they are cards rather than
// lines, and they need a toggle callback nothing else here takes. Excluding
// them keeps every prop on this type genuinely required.
type TerminalLineProps = {
  line: Exclude<SearchTerminalLine, TerminalResultLine>;
  drops: SearchIntentDrop[];
  searchRoute: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Words carry every status here, with no glyph vocabulary to learn. The only
// marks on this surface are on the cards, and none of them stands beside a
// verdict.
/** Render one buffer line, whatever kind it turned out to be. */
export function TerminalLine({
  line,
  drops,
  searchRoute,
}: TerminalLineProps) {
  switch (line.kind) {
    case TerminalLineKind.Prompt:
      return (
        <div className="flex gap-[1ch] pt-4 first:pt-0">
          <span aria-hidden="true" className="text-primary shrink-0">
            ❯
          </span>
          <span className="text-pretty">{line.rawQuery}</span>
        </div>
      );

    case TerminalLineKind.Intent:
      return <TerminalIntentLine line={line} drops={drops} searchRoute={searchRoute} />;

    // No "warn" label column any more: the only warning that still reaches the
    // page is one that changed what the reader is looking at, so it is written
    // as a sentence rather than filed under a severity. Set off by a rule
    // rather than by colour, which would rank it against the results below it.
    case TerminalLineKind.Warn:
      return (
        <p className="border-border text-muted-foreground my-1 border-l-2 py-1 pl-3 text-pretty">
          {line.text}
        </p>
      );

    case TerminalLineKind.Note:
      return (
        <p className="text-muted-foreground whitespace-pre-wrap">{line.text}</p>
      );

    case TerminalLineKind.Error:
      return (
        <div className="grid grid-cols-[minmax(0,6ch)_minmax(0,1fr)] gap-x-[1ch]">
          <span className="text-destructive">error</span>
          <span className="text-pretty">{line.text}</span>
        </div>
      );

    case TerminalLineKind.Empty:
      return (
        <div className="flex flex-col gap-1 pt-2">
          <p className="text-pretty">{line.text}</p>
          {line.hint === null ? null : (
            <p className="text-muted-foreground">hint: {line.hint}</p>
          )}
        </div>
      );
  }
}
