import { TerminalLineKind } from "@/lib/enums/search-terminal";
import type { SearchTerminalView } from "@/lib/types/search-terminal";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchCommandLogProps = {
  lines: SearchTerminalView["commandLog"];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Monospace because this output really is a log: `help` is a fixed-width table,
// and an error here answers a command rather than a search.
/** What typed commands printed, under the query bar. */
export function SearchCommandLog({ lines }: SearchCommandLogProps) {
  if (lines.length === 0) return null;

  return (
    <ol
      role="list"
      aria-label="Command output"
      className="bg-muted/50 border-border flex list-none flex-col gap-1 overflow-x-auto rounded-md border px-3 py-2 font-mono text-xs"
    >
      {lines.map((line) => (
        <li key={line.id} className="flex gap-[1ch]">
          {line.kind === TerminalLineKind.Error ? (
            <span className="text-status-red shrink-0">error</span>
          ) : null}
          <span className="text-muted-foreground whitespace-pre-wrap">
            {line.text}
          </span>
        </li>
      ))}
    </ol>
  );
}
