import { lstat, mkdir, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  CODE_REVIEW_QUARANTINED_FILE_NAMES,
  CODE_REVIEW_QUARANTINED_ROOT_PATHS,
} from "@/lib/constants/code-review";
import { runGit } from "../git/run-git.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type QuarantineUntrustedPathsInput = {
  repo: string;
  quarantine: string;
};

type TrackedEntry = {
  mode: string;
  path: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SYMLINK_MODE = "120000";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether anything, even a dangling symlink, sits at a path. */
async function pathExists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

/** Every tracked path with its git mode, from `git ls-files -s -z`. */
async function listTrackedEntries(repo: string): Promise<TrackedEntry[]> {
  const output = await runGit({ args: ["ls-files", "-s", "-z"], cwd: repo });
  return output
    .split("\0")
    .filter((line) => line.length > 0)
    .flatMap((line) => {
      const tab = line.indexOf("\t");
      const mode = line.split(" ")[0];
      return tab === -1 || mode === undefined ? [] : [{ mode, path: line.slice(tab + 1) }];
    });
}

// The read tool follows symlinks, so a committed link would open files outside the
// repo. Verification reads cited files with `git show HEAD:<path>`, never the
// working tree, so a moved file stays citable and its content stays in the diff.
/** Move candidate agent config and every tracked symlink out of the repo; returns the moved paths. */
export async function quarantineUntrustedPaths({
  repo,
  quarantine,
}: QuarantineUntrustedPathsInput): Promise<string[]> {
  const tracked = await listTrackedEntries(repo);
  const agentFiles = tracked
    .filter(({ path }) => CODE_REVIEW_QUARANTINED_FILE_NAMES.includes(path.split("/").pop() ?? ""))
    .map(({ path }) => path);
  const symlinks = tracked.filter(({ mode }) => mode === SYMLINK_MODE).map(({ path }) => path);

  const moved: string[] = [];
  // Root paths go first so a match inside a moved directory is already gone.
  for (const path of [...CODE_REVIEW_QUARANTINED_ROOT_PATHS, ...agentFiles, ...symlinks]) {
    const source = join(repo, path);
    if (!(await pathExists(source))) continue;
    const target = join(quarantine, path);
    await mkdir(dirname(target), { recursive: true });
    await rename(source, target);
    moved.push(path);
  }
  return moved.toSorted();
}
