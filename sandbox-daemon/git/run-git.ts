import { WorkbenchBootstrapError } from "@/lib/errors/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RunGitInput = {
  args: readonly string[];
  cwd?: string;
  /** Extra variables layered over the daemon's own, such as a private `GIT_INDEX_FILE`. */
  env?: Readonly<Record<string, string>>;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// `GIT_TERMINAL_PROMPT=0` is already in the image, but a daemon started outside
// it would otherwise hang forever on a credential prompt nobody can answer.
/** Run one git command, returning its stdout or throwing what it printed. */
export async function runGit({ args, cwd, env }: RunGitInput): Promise<string> {
  const process = Bun.spawn(["git", ...args], {
    ...(cwd === undefined ? {} : { cwd }),
    env: { ...Bun.env, GIT_TERMINAL_PROMPT: "0", ...env },
    stdout: "pipe",
    stderr: "pipe",
  });

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);

  if (exitCode !== 0) {
    throw new WorkbenchBootstrapError(
      `git ${args.join(" ")} failed: ${stderr.trim() || stdout.trim()}`,
    );
  }

  return stdout.trim();
}

// The trimming `runGit` corrupts anything whitespace is significant in: a `-z`
// NUL stream loses its final separator, and `git show` loses trailing newlines.
/** Run one git command, returning its stdout verbatim or throwing what it printed. */
export async function runGitRaw({ args, cwd, env }: RunGitInput): Promise<string> {
  const process = Bun.spawn(["git", ...args], {
    ...(cwd === undefined ? {} : { cwd }),
    env: { ...Bun.env, GIT_TERMINAL_PROMPT: "0", ...env },
    stdout: "pipe",
    stderr: "pipe",
  });

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);

  if (exitCode !== 0) {
    throw new WorkbenchBootstrapError(
      `git ${args.join(" ")} failed: ${stderr.trim() || stdout.trim()}`,
    );
  }

  return stdout;
}

/** Whether a git command succeeds, for the existence checks bootstrap branches on. */
export async function succeedsGit({ args, cwd, env }: RunGitInput): Promise<boolean> {
  const process = Bun.spawn(["git", ...args], {
    ...(cwd === undefined ? {} : { cwd }),
    env: { ...Bun.env, GIT_TERMINAL_PROMPT: "0", ...env },
    stdout: "ignore",
    stderr: "ignore",
  });

  return (await process.exited) === 0;
}
