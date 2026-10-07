"use client";

import { useState } from "react";
import { diffLines } from "diff";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** What one rendered line of a body diff is. */
enum BodyDiffLineKind {
  Added = "added",
  Removed = "removed",
  Gap = "gap",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotBriefBodyDiffProps = {
  from: string;
  to: string;
};

type BodyDiffLine = {
  kind: BodyDiffLineKind;
  text: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Past this many changed lines the diff is capped behind Show more, so a
// rewrite cannot push the card's buttons out of view.
const DIFF_CLAMP_MIN_LINES = 12;

const LINE_PREFIXES: Record<BodyDiffLineKind, string> = {
  [BodyDiffLineKind.Added]: "+",
  [BodyDiffLineKind.Removed]: "−",
  [BodyDiffLineKind.Gap]: " ",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Unchanged runs collapse to one gap line: the recruiter confirms what moves,
// and the whole brief is one click away in the editor.
/** The changed lines of a body edit, with a gap line where unchanged text sits between. */
function toBodyDiffLines(from: string, to: string): BodyDiffLine[] {
  const lines = diffLines(from, to).flatMap((part): BodyDiffLine[] => {
    if (!part.added && !part.removed) {
      return [{ kind: BodyDiffLineKind.Gap, text: "⋯" }];
    }
    const kind = part.added ? BodyDiffLineKind.Added : BodyDiffLineKind.Removed;
    return part.value
      .replace(/\n$/, "")
      .split("\n")
      .map((text) => ({ kind, text }));
  });
  const first = lines.findIndex((line) => line.kind !== BodyDiffLineKind.Gap);
  const last = lines.findLastIndex(
    (line) => line.kind !== BodyDiffLineKind.Gap,
  );
  return first === -1 ? [] : lines.slice(first, last + 1);
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Rendered as plain text like every model-written string on a card, never as
// Markdown, so the recruiter reads exactly the characters that will be saved.
/** A brief body edit as removed and added lines, capped behind Show more once long. */
export function CopilotBriefBodyDiff({ from, to }: CopilotBriefBodyDiffProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const lines = toBodyDiffLines(from, to);
  const isLong = lines.length > DIFF_CLAMP_MIN_LINES;
  const shown =
    isLong && !isExpanded ? lines.slice(0, DIFF_CLAMP_MIN_LINES) : lines;

  return (
    <div className="flex flex-col items-start gap-1">
      <div className="w-full overflow-x-auto rounded-md border border-border font-mono text-xs">
        {shown.map((line, index) => (
          <div
            key={index}
            className={cn(
              "flex whitespace-pre-wrap",
              line.kind === BodyDiffLineKind.Added &&
                "bg-status-green-muted text-foreground",
              line.kind === BodyDiffLineKind.Removed &&
                "bg-status-red-muted text-muted-foreground",
              line.kind === BodyDiffLineKind.Gap && "text-muted-foreground",
            )}
          >
            {/* A gutter column of its own, so a list dash in the brief never reads as a second marker. */}
            <span
              aria-hidden
              className={cn(
                "w-6 shrink-0 border-r border-border py-px text-center select-none",
                line.kind === BodyDiffLineKind.Added && "text-status-green",
                line.kind === BodyDiffLineKind.Removed && "text-status-red",
              )}
            >
              {LINE_PREFIXES[line.kind]}
            </span>
            <span className="min-w-0 px-2 py-px break-words">{line.text}</span>
          </div>
        ))}
      </div>
      {isLong && (
        <button
          type="button"
          className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground"
          onClick={() => setIsExpanded((current) => !current)}
        >
          {isExpanded ? "Show less" : `Show all ${lines.length} lines`}
        </button>
      )}
    </div>
  );
}
