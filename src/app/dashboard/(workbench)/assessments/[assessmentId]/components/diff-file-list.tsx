"use client";

import {
  ArrowRight,
  FilePlus,
  PencilSimple,
  Trash,
} from "@phosphor-icons/react";
import { DiffFileStatus } from "@/lib/enums/workbench";
import { cn } from "@/lib/helpers/common/cn";
import type { DiffFileSummary } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DiffFileListProps = {
  files: readonly DiffFileSummary[];
  selectedPath: string | null;
  onSelect: (path: string) => void;
};

type DiffFileRowProps = {
  file: DiffFileSummary;
  isSelected: boolean;
  onSelect: (path: string) => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A glyph per status, coloured by whether the change adds, edits, or removes; the
// row keeps its own text colour so only the icon carries the status hue.
function DiffFileStatusIcon({ status }: { status: DiffFileStatus }) {
  switch (status) {
    case DiffFileStatus.Added:
      return <FilePlus aria-hidden className="size-4 shrink-0 text-primary" />;
    case DiffFileStatus.Deleted:
      return <Trash aria-hidden className="size-4 shrink-0 text-destructive" />;
    case DiffFileStatus.Renamed:
      return (
        <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      );
    case DiffFileStatus.Modified:
      return (
        <PencilSimple aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      );
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The basename is the readable part, so the directory is dimmed rather than
// truncated away; a rename shows where the file came from beneath it.
function DiffFileRow({ file, isSelected, onSelect }: DiffFileRowProps) {
  const lastSlash = file.path.lastIndexOf("/");
  const directory = lastSlash === -1 ? "" : file.path.slice(0, lastSlash + 1);
  const name = file.path.slice(lastSlash + 1);

  return (
    <button
      type="button"
      onClick={() => onSelect(file.path)}
      className={cn(
        "flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-accent",
        isSelected ? "bg-accent" : null,
      )}
    >
      <DiffFileStatusIcon status={file.status} />

      <span className="min-w-0 flex-1 truncate">
        <span className="text-muted-foreground">{directory}</span>
        <span className="text-foreground">{name}</span>
      </span>

      {file.isBinary ? (
        <span className="text-muted-foreground shrink-0">binary</span>
      ) : (
        <span className="flex shrink-0 items-center gap-1 tabular-nums">
          {file.additions !== null && file.additions > 0 ? (
            <span className="text-primary">+{file.additions}</span>
          ) : null}
          {file.deletions !== null && file.deletions > 0 ? (
            <span className="text-destructive">−{file.deletions}</span>
          ) : null}
        </span>
      )}
    </button>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The scrollable list of changed files, one selectable row each. */
export function DiffFileList({ files, selectedPath, onSelect }: DiffFileListProps) {
  return (
    <div className="flex flex-col overflow-y-auto">
      {files.map((file) => (
        <DiffFileRow
          key={file.path}
          file={file}
          isSelected={file.path === selectedPath}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}
