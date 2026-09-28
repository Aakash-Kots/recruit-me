"use client";

import {
  CaretDown,
  CaretRight,
  CircleNotch,
  File,
  Folder,
  FolderOpen,
} from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { WORKBENCH_LIST_FILES_MAX } from "@/lib/constants/workbench";
import {
  DiffFileStatus,
  WorkbenchFileTreeNodeKind,
  WorkbenchTabKind,
} from "@/lib/enums/workbench";
import { cn } from "@/lib/helpers/common/cn";
import { buildWorkbenchFileTree } from "@/lib/helpers/workbench/build-workbench-file-tree";
import type {
  WorkbenchFileTreeDirectory,
  WorkbenchFileTreeFile,
  WorkbenchFileTreeNode,
  WorkbenchFsHandle,
} from "@/lib/types/workbench";
import { ScrollArea } from "@/shadcn-components/scroll-area";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpExplorerProps = {
  worktreeId: string;
  fs: WorkbenchFsHandle;
};

/** Folder open state the candidate has set by hand, keyed by folder path. */
type FolderOverrides = Readonly<Record<string, boolean>>;

type TreeLevelProps = {
  nodes: readonly WorkbenchFileTreeNode[];
  depth: number;
  overrides: FolderOverrides;
  activePath: string | null;
  onToggleFolder: (folder: WorkbenchFileTreeDirectory) => void;
  onOpenFile: (path: string) => void;
};

type FolderRowProps = Omit<TreeLevelProps, "nodes"> & {
  folder: WorkbenchFileTreeDirectory;
};

type FileRowProps = {
  file: WorkbenchFileTreeFile;
  depth: number;
  isActive: boolean;
  onOpenFile: (path: string) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Deleted files never reach the tree, since the listing reads the working copy.
const STATUS_LETTERS: Record<DiffFileStatus, string> = {
  [DiffFileStatus.Added]: "A",
  [DiffFileStatus.Modified]: "M",
  [DiffFileStatus.Deleted]: "D",
  [DiffFileStatus.Renamed]: "R",
};

const STATUS_LABELS: Record<DiffFileStatus, string> = {
  [DiffFileStatus.Added]: "added since submit",
  [DiffFileStatus.Modified]: "modified since submit",
  [DiffFileStatus.Deleted]: "deleted since submit",
  [DiffFileStatus.Renamed]: "renamed since submit",
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function FileRow({ file, depth, isActive, onOpenFile }: FileRowProps) {
  return (
    <li>
      <button
        type="button"
        title={file.path}
        aria-current={isActive ? "true" : undefined}
        onClick={() => onOpenFile(file.path)}
        // Inline, because Tailwind cannot see a class computed from the depth.
        style={{ paddingLeft: `${0.5 + (depth + 1) * 0.75}rem` }}
        className={cn(
          "hover:bg-muted flex w-full cursor-pointer items-center gap-1.5 py-0.5 pr-2 text-left text-xs",
          isActive && "bg-muted",
        )}
      >
        <File aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
        <span
          className={cn("min-w-0 flex-1 truncate", file.status !== null && "text-primary")}
        >
          {file.name}
        </span>
        {file.status === null ? null : (
          <span className="text-primary font-mono text-[10px] font-medium">
            {STATUS_LETTERS[file.status]}
            <span className="sr-only">, {STATUS_LABELS[file.status]}</span>
          </span>
        )}
      </button>
    </li>
  );
}

function FolderRow({ folder, ...levelProps }: FolderRowProps) {
  const isOpen = levelProps.overrides[folder.path] ?? folder.hasChanges;
  const Caret = isOpen ? CaretDown : CaretRight;
  const FolderIcon = isOpen ? FolderOpen : Folder;

  return (
    <li>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => levelProps.onToggleFolder(folder)}
        style={{ paddingLeft: `${0.5 + levelProps.depth * 0.75}rem` }}
        className="hover:bg-muted flex w-full cursor-pointer items-center gap-1 py-0.5 pr-2 text-left text-xs"
      >
        <Caret aria-hidden className="text-muted-foreground size-3 shrink-0" />
        <FolderIcon aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
        <span className="min-w-0 flex-1 truncate">{folder.name}</span>
        {folder.hasChanges ? (
          <span aria-hidden className="bg-primary size-1.5 shrink-0 rounded-full" />
        ) : null}
      </button>
      {isOpen ? (
        <TreeLevel
          {...levelProps}
          nodes={folder.children}
          depth={levelProps.depth + 1}
        />
      ) : null}
    </li>
  );
}

function TreeLevel({ nodes, ...levelProps }: TreeLevelProps) {
  return (
    <ul>
      {nodes.map((node) =>
        node.kind === WorkbenchFileTreeNodeKind.Directory ? (
          <FolderRow key={node.path} folder={node} {...levelProps} />
        ) : (
          <FileRow
            key={node.path}
            file={node}
            depth={levelProps.depth}
            isActive={node.path === levelProps.activePath}
            onOpenFile={levelProps.onOpenFile}
          />
        ),
      )}
    </ul>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Folders holding a change start open, so what moved since submit is one glance
// away; a folder the candidate opens or closes by hand stays that way.
/** The follow-up's file tree, marking every file changed since the submitted commit. */
export function FollowUpExplorer({ worktreeId, fs }: FollowUpExplorerProps) {
  const paths = useWorkbenchStore((state) => state.diff.paths[worktreeId]);
  const changedFiles = useWorkbenchStore(
    (state) => state.diff.byWorktreeId[worktreeId]?.files,
  );
  const activePath = useWorkbenchStore((state) => {
    const activeTabId = state.tabs.activeTabIdByWorktreeId[worktreeId] ?? null;
    const activeTab = state.tabs.tabsByWorktreeId[worktreeId]?.find(
      (tab) => tab.id === activeTabId,
    );
    return activeTab?.kind === WorkbenchTabKind.File ? activeTab.path : null;
  });
  const [overrides, setOverrides] = useState<FolderOverrides>({});

  const tree = useMemo(
    () =>
      paths === undefined
        ? null
        : buildWorkbenchFileTree({
            paths,
            statusByPath: new Map(
              (changedFiles ?? []).map((file) => [file.path, file.status]),
            ),
          }),
    [changedFiles, paths],
  );

  function handleToggleFolder(folder: WorkbenchFileTreeDirectory): void {
    setOverrides((current) => ({
      ...current,
      [folder.path]: !(current[folder.path] ?? folder.hasChanges),
    }));
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="text-muted-foreground shrink-0 px-3 py-2 text-[11px] font-medium tracking-wide uppercase">
        Explorer
      </div>

      {tree === null ? (
        <div className="flex flex-1 items-center justify-center">
          <CircleNotch
            aria-label="Loading files"
            className="text-muted-foreground size-5 motion-safe:animate-spin"
          />
        </div>
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <nav aria-label="Files" className="pb-2">
            <TreeLevel
              nodes={tree}
              depth={0}
              overrides={overrides}
              activePath={activePath}
              onToggleFolder={handleToggleFolder}
              onOpenFile={(path) => fs.openFile({ worktreeId, path })}
            />
          </nav>
        </ScrollArea>
      )}

      {paths !== undefined && paths.length >= WORKBENCH_LIST_FILES_MAX ? (
        <p className="border-border text-muted-foreground shrink-0 border-t px-3 py-2 text-xs">
          Showing the first {WORKBENCH_LIST_FILES_MAX.toLocaleString()} files. Press
          ⌘P to find the rest.
        </p>
      ) : null}
    </div>
  );
}
