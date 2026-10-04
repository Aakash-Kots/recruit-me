import { CAPTURE_VERIFICATION_PROGRAMS } from "@/lib/constants/capture";
import type { VerificationCategory } from "@/lib/enums/capture";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SEGMENT_SEPARATOR = /&&|\|\||;|\|/;

const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;

// A Map, so a name like `constructor` never reads off the object's prototype.
const CATEGORY_BY_NAME: ReadonlyMap<string, VerificationCategory> = new Map(
  Object.entries(CAPTURE_VERIFICATION_PROGRAMS),
);

// Each of these runs the script or program named by its next argument, after an
// optional `run` subcommand.
const PACKAGE_RUNNERS: ReadonlySet<string> = new Set([
  "bun",
  "npm",
  "pnpm",
  "yarn",
]);

const ARGUMENT_RUNNERS: ReadonlySet<string> = new Set([
  "npx",
  "bunx",
  "cargo",
  "go",
  "make",
]);

const PYTHON_PROGRAMS: ReadonlySet<string> = new Set(["python", "python3"]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function withoutFlags(words: readonly string[]): string[] {
  const firstArgument = words.findIndex((word) => !word.startsWith("-"));
  return firstArgument === -1 ? [] : words.slice(firstArgument);
}

// Unwraps runners until it reaches the program or script that does the work, so
// `uv run python -m pytest` resolves to `pytest`.
function toProgramName(words: readonly string[]): string | null {
  const [first, ...rest] = words;
  if (first === undefined) return null;
  const program = first.split("/").at(-1) ?? first;
  if (PACKAGE_RUNNERS.has(program)) {
    const argumentsAfterFlags = withoutFlags(rest);
    return toProgramName(
      argumentsAfterFlags[0] === "run"
        ? withoutFlags(argumentsAfterFlags.slice(1))
        : argumentsAfterFlags,
    );
  }
  if (ARGUMENT_RUNNERS.has(program)) return toProgramName(withoutFlags(rest));
  if (program === "uv" && rest[0] === "run") {
    return toProgramName(withoutFlags(rest.slice(1)));
  }
  if (PYTHON_PROGRAMS.has(program)) {
    const moduleFlag = rest.indexOf("-m");
    return moduleFlag === -1
      ? program
      : toProgramName(rest.slice(moduleFlag + 1));
  }
  return program.split(":")[0] ?? program;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Matches the program, never a word anywhere in the command, so `ls tests/` and
// `grep -r test` run no check; the first segment that runs one decides.
/** Which kind of check a shell command runs, or null when it runs none. */
export function toVerificationCategory(
  command: string,
): VerificationCategory | null {
  for (const segment of command.split(SEGMENT_SEPARATOR)) {
    const words = segment.trim().split(/\s+/).filter(Boolean);
    const firstProgramWord = words.findIndex(
      (word) => !ENV_ASSIGNMENT.test(word),
    );
    if (firstProgramWord === -1) continue;
    const name = toProgramName(words.slice(firstProgramWord));
    const category = name === null ? undefined : CATEGORY_BY_NAME.get(name);
    if (category !== undefined) return category;
  }
  return null;
}
