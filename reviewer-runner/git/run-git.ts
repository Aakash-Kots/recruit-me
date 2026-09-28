import { CodeReviewRunnerError } from "@/lib/errors/code-review";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RunGitInput = {
  args: readonly string[];
  cwd: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The clone's credential is gone by now, so a lazy blob fetch must fail fast
// instead of waiting on a prompt nobody can answer.
/** Run one git command in the repo, returning its stdout or throwing what it printed. */
export async function runGit({ args, cwd }: RunGitInput): Promise<string> {
  const child = Bun.spawn(["git", ...args], {
    cwd,
    env: { ...Bun.env, GIT_TERMINAL_PROMPT: "0" },
    stdout: "pipe",
    stderr: "pipe",
  });

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);

  if (exitCode !== 0) {
    throw new CodeReviewRunnerError(
      `git ${args[0] ?? ""} failed: ${stderr.trim() || stdout.trim()}`,
    );
  }
  return stdout;
}
