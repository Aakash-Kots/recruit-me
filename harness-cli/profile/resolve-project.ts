import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import { basename, join, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { AGENTIC_LOCAL_PROJECT_KEY_PREFIX } from "@/lib/constants/agentic-profile";
import { HARNESS_COMMITTED_SETTINGS_MARKER } from "@/lib/constants/harness";
import { normalizeGitRemote } from "@/lib/helpers/agentic-profile/normalize-git-remote";
import { toSha256Hex } from "@/lib/helpers/common/to-sha256-hex";
import { readTextFile } from "../runtime/read-text-file.ts";
import { readInstalledAssessment } from "../settings/install-marker.ts";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** What a session's working directory turned out to be. */
export enum ProjectKind {
  Repository = "repository",
  NotARepository = "not_a_repository",
  Assessment = "assessment",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A repository whose sessions can be captured once the candidate includes it. */
export type RepositoryProject = {
  kind: ProjectKind.Repository;
  projectKey: string;
  displayName: string;
  /** Sent only when it normalises to the key, which the server checks. */
  gitRemote: string | null;
  /** The checkout the session ran in, which condensed paths are made relative to. */
  root: string;
};

/** A working directory's project, or why its sessions are never uploaded. */
export type ResolvedProject =
  | RepositoryProject
  | { kind: ProjectKind.NotARepository }
  | { kind: ProjectKind.Assessment; root: string };

/** One working directory to classify, relative to this machine's home. */
export type ResolveProjectInput = {
  cwd: string;
  homeDir: string;
  /** Directories whose sessions are throwaway work; defaults to `/tmp`. */
  scratchRoots?: readonly string[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DEFAULT_SCRATCH_ROOTS: readonly string[] = ["/tmp", "/private/tmp"];

const GIT_TIMEOUT_MS = 5_000;

const runFile = promisify(execFile);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Null on any failure: not a repository, git missing, or the directory gone.
async function runGit(cwd: string, args: readonly string[]): Promise<string | null> {
  try {
    const { stdout } = await runFile("git", ["-C", cwd, ...args], {
      timeout: GIT_TIMEOUT_MS,
    });
    return stdout.trim();
  } catch {
    return null;
  }
}

function isWithin(path: string, root: string): boolean {
  return path === root || path.startsWith(`${root}${sep}`);
}

async function isAssessmentRepository(root: string): Promise<boolean> {
  const committedSettings = await readTextFile(join(root, ".claude", "settings.json"));
  if (committedSettings?.includes(HARNESS_COMMITTED_SETTINGS_MARKER)) return true;
  return (await readInstalledAssessment(root)) !== null;
}

// An HTTPS remote can embed a token; only the credential-free form leaves the machine.
function withoutCredentials(remote: string): string {
  if (!URL.canParse(remote)) return remote;
  const url = new URL(remote);
  if (url.username === "" && url.password === "") return remote;
  url.username = "";
  url.password = "";
  return url.href;
}

// The common git dir is shared by every worktree of a clone, so a clone without
// a remote still groups its worktrees under one key.
async function toLocalProjectKey(commonGitDir: string): Promise<string> {
  return `${AGENTIC_LOCAL_PROJECT_KEY_PREFIX}${await toSha256Hex(commonGitDir)}`;
}

// /////////////////////////////////////////////
/* Resolver */
// /////////////////////////////////////////////

/** Classify a session's working directory as a repository, an assessment, or neither. */
export async function resolveProject({
  cwd,
  homeDir,
  scratchRoots = DEFAULT_SCRATCH_ROOTS,
}: ResolveProjectInput): Promise<ResolvedProject> {
  const directory = resolve(cwd);
  if (
    directory === resolve(homeDir) ||
    scratchRoots.some((root) => isWithin(directory, root))
  ) {
    return { kind: ProjectKind.NotARepository };
  }
  const exists = await stat(directory).then(
    (info) => info.isDirectory(),
    () => false,
  );
  if (!exists) return { kind: ProjectKind.NotARepository };

  const revParse = await runGit(directory, [
    "rev-parse",
    "--show-toplevel",
    "--git-common-dir",
  ]);
  const [root, commonDir] = revParse?.split("\n") ?? [];
  if (!root || !commonDir) return { kind: ProjectKind.NotARepository };
  if (await isAssessmentRepository(root)) {
    return { kind: ProjectKind.Assessment, root };
  }

  const origin = await runGit(root, ["remote", "get-url", "origin"]);
  const remote = origin ? withoutCredentials(origin) : null;
  const remoteKey = remote ? normalizeGitRemote(remote) : null;
  if (remote !== null && remoteKey !== null) {
    return {
      kind: ProjectKind.Repository,
      projectKey: remoteKey,
      displayName: remoteKey.slice(remoteKey.indexOf("/") + 1),
      gitRemote: remote,
      root,
    };
  }
  return {
    kind: ProjectKind.Repository,
    projectKey: await toLocalProjectKey(resolve(root, commonDir)),
    displayName: basename(root),
    gitRemote: null,
    root,
  };
}
