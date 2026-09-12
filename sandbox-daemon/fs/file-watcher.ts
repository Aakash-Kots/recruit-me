import { watch } from "node:fs";
import { sep } from "node:path";
import { WORKBENCH_FS_WATCH_DEBOUNCE_MS } from "@/lib/constants/workbench";
import { isIgnoredDiffPath } from "@/lib/helpers/workbench/is-ignored-diff-path";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateFileWatcherInput = {
  worktreePath: string;
  onPaths: (paths: string[]) => void;
};

/** One worktree's recursive watch, coalesced into debounced batches of paths. */
export type FileWatcher = {
  close: () => void;
};

// /////////////////////////////////////////////
/* Watcher */
// /////////////////////////////////////////////

// A recursive watch is the whole tree in one handle; changes are coalesced over a
// debounce so a save that touches many files pushes one `files_changed`, not many.
/** Watch a worktree for external edits, batching changed paths to the caller. */
export function createFileWatcher({
  worktreePath,
  onPaths,
}: CreateFileWatcherInput): FileWatcher {
  const pending = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;

  function flush(): void {
    timer = null;
    if (pending.size === 0) return;
    const paths = [...pending];
    pending.clear();
    onPaths(paths);
  }

  function record(rawName: string): void {
    const normalized = rawName.split(sep).join("/");
    // Git's own object churn is not an edit the candidate made, and the ignore
    // list drops the same generated paths the diff summary would prune anyway.
    if (normalized === ".git" || normalized.startsWith(".git/")) return;
    if (isIgnoredDiffPath(normalized)) return;

    pending.add(normalized);
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(flush, WORKBENCH_FS_WATCH_DEBOUNCE_MS);
  }

  let watcher: ReturnType<typeof watch> | null = null;
  try {
    watcher = watch(worktreePath, { recursive: true }, (_event, filename) => {
      if (filename === null) return;
      record(filename);
    });
    watcher.on("error", (error) => {
      console.error("[fs] watch error", worktreePath, error);
    });
  } catch (error) {
    // A kernel without recursive watch leaves the diff to refresh on turns,
    // saves, and the manual button rather than taking the daemon down.
    console.error("[fs] recursive watch unavailable", worktreePath, error);
  }

  return {
    close: () => {
      if (timer !== null) clearTimeout(timer);
      watcher?.close();
    },
  };
}
