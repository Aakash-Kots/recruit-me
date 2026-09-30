"use client";

import { ArrowRight, CaretRight } from "@phosphor-icons/react";
import { useHighlightedCode } from "@/hooks/use-highlighted-code";
import {
  FollowUpDiffLineKind,
  FollowUpEditsState,
} from "@/lib/enums/assessment-follow-ups";
import { resolveLanguageFromPath } from "@/lib/helpers/code-highlighting/resolve-code-language";
import { cn } from "@/lib/helpers/common/cn";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  CapturedFollowUpEdits,
  FollowUpDiffFile,
  FollowUpDiffHunk,
  FollowUpDiffLine,
  FollowUpEditsView,
} from "@/lib/types/assessment-follow-ups";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";
import { HighlightedCodeLine } from "@/shared-components/highlighted-code";
import { ListBox, ListBoxFooter, ListBoxRows } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentFollowUpEditsProps = {
  edits: FollowUpEditsView;
};

type CapturedEditsProps = {
  edits: CapturedFollowUpEdits;
};

type DiffFileRowProps = {
  file: FollowUpDiffFile;
};

type DiffHunkProps = {
  hunk: FollowUpDiffHunk;
  /** The Shiki language of the file the hunk belongs to. */
  language: string;
};

type DiffHunkRow = {
  line: FollowUpDiffLine;
  /** The line's position within the side it is drawn from. */
  sideIndex: number;
};

type DiffHunkSides = {
  /** The hunk as the file read before: context and removed lines. */
  oldCode: string;
  /** The hunk as the file reads after: context and added lines. */
  newCode: string;
  rows: DiffHunkRow[];
};

type ChangeCountsProps = {
  additions: number;
  deletions: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LINE_PREFIXES: Record<FollowUpDiffLineKind, string> = {
  [FollowUpDiffLineKind.Added]: "+",
  [FollowUpDiffLineKind.Removed]: "−",
  [FollowUpDiffLineKind.Context]: " ",
};

const UNSAVED_EDITS_NOTES: Record<
  Exclude<FollowUpEditsState, FollowUpEditsState.Captured>,
  string
> = {
  [FollowUpEditsState.Pending]:
    "The edits are saved when the follow-up closes.",
  [FollowUpEditsState.Missing]: "The edits from this follow-up could not be saved.",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Each side is highlighted as one text, so a block comment or template string
// spanning several rows keeps its colour on every row.
function splitDiffHunkSides(lines: FollowUpDiffLine[]): DiffHunkSides {
  const oldLines = lines.filter(
    (line) => line.kind !== FollowUpDiffLineKind.Added,
  );
  const newLines = lines.filter(
    (line) => line.kind !== FollowUpDiffLineKind.Removed,
  );

  return {
    oldCode: oldLines.map((line) => line.text).join("\n"),
    newCode: newLines.map((line) => line.text).join("\n"),
    rows: lines.map((line) => ({
      line,
      sideIndex:
        line.kind === FollowUpDiffLineKind.Removed
          ? oldLines.indexOf(line)
          : newLines.indexOf(line),
    })),
  };
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ChangeCounts({ additions, deletions }: ChangeCountsProps) {
  return (
    <span className="shrink-0 text-xs tabular-nums">
      <span className="text-status-green">+{additions}</span>{" "}
      <span className="text-status-red">−{deletions}</span>
    </span>
  );
}

function DiffHunk({ hunk, language }: DiffHunkProps) {
  const { oldCode, newCode, rows } = splitDiffHunkSides(hunk.lines);
  const oldHighlighted = useHighlightedCode({ code: oldCode, language });
  const newHighlighted = useHighlightedCode({ code: newCode, language });

  return (
    <div className="flex flex-col">
      <div className="bg-muted/50 text-muted-foreground px-3 py-1">
        Line {hunk.newStart}
      </div>
      {rows.map(({ line, sideIndex }, index) => {
        const highlighted =
          line.kind === FollowUpDiffLineKind.Removed
            ? oldHighlighted?.[sideIndex]
            : newHighlighted?.[sideIndex];

        return (
          <div
            key={index}
            className={cn(
              "flex gap-2 px-3 py-px whitespace-pre-wrap",
              line.kind === FollowUpDiffLineKind.Added &&
                "bg-status-green-muted text-foreground",
              line.kind === FollowUpDiffLineKind.Removed &&
                "bg-status-red-muted text-muted-foreground",
            )}
          >
            <span aria-hidden className="shrink-0 select-none">
              {LINE_PREFIXES[line.kind]}
            </span>
            <span className="min-w-0 break-all">
              {highlighted === undefined ? (
                line.text
              ) : (
                <HighlightedCodeLine line={highlighted} />
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// A binary file, or one past the line budget, has no lines to open onto, so its
// row is a plain label rather than a toggle.
function DiffFileRow({ file }: DiffFileRowProps) {
  const heading = (
    <>
      <span className="min-w-0 flex-1 truncate font-mono text-xs">
        {file.previousPath === null ? null : (
          <>
            <span className="text-muted-foreground">{file.previousPath}</span>
            <ArrowRight aria-hidden className="mx-1 inline size-3" />
          </>
        )}
        {file.path}
      </span>
      {file.isBinary ? (
        <span className="text-muted-foreground shrink-0 text-xs">Binary</span>
      ) : (
        <ChangeCounts additions={file.additions} deletions={file.deletions} />
      )}
    </>
  );

  if (file.hunks.length === 0) {
    return (
      <div className="flex items-center gap-3 py-3 pr-4 pl-10">{heading}</div>
    );
  }

  return (
    <Collapsible>
      <CollapsibleTrigger className="hover:bg-muted/50 group flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left">
        <CaretRight
          aria-hidden
          className="text-muted-foreground size-3.5 shrink-0 transition-transform group-data-[state=open]:rotate-90"
        />
        {heading}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="border-border flex flex-col gap-2 overflow-x-auto border-t py-2 font-mono text-xs">
          {file.hunks.map((hunk) => (
            <DiffHunk
              key={`${hunk.oldStart}:${hunk.newStart}`}
              hunk={hunk}
              language={resolveLanguageFromPath(file.path)}
            />
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function CapturedEdits({ edits }: CapturedEditsProps) {
  if (edits.files.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        No files were changed during the follow-up.
      </p>
    );
  }

  return (
    <ListBox>
      <ListBoxRows>
        {edits.files.map((file) => (
          <DiffFileRow key={file.path} file={file} />
        ))}
      </ListBoxRows>
      {edits.hiddenLineCount === 0 ? null : (
        <ListBoxFooter>
          {pluralize(edits.hiddenLineCount, "more line")} not shown.
        </ListBoxFooter>
      )}
    </ListBox>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The files a follow-up changed, each opening onto its diff. */
export function AssessmentFollowUpEdits({ edits }: AssessmentFollowUpEditsProps) {
  if (edits.state === FollowUpEditsState.Captured) {
    return <CapturedEdits edits={edits} />;
  }
  return (
    <p className="text-muted-foreground text-sm">
      {UNSAVED_EDITS_NOTES[edits.state]}
    </p>
  );
}
