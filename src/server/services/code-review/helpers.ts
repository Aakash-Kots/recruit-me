import { CODE_REVIEW_ERROR_TAIL_CHARS } from "@/lib/constants/code-review";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToSlotUserCommandInput = {
  slotUser: string;
  /** Env names passed through from the root command's own env; secrets go here, never in argv. */
  preservedEnvNames: readonly string[];
  /** Non-secret env set on the command line, so sudo's env policy can't reset it. */
  plainEnvs: Readonly<Record<string, string>>;
  command: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One value as a single-quoted shell word. */
export function toShellWord(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

// sudo resets HOME and PATH whatever it is told to preserve, so only secrets ride
// --preserve-env (keeping them out of argv and `ps`); the rest are set with `env`.
/** A root shell command that runs `command` as one slot's unix user. */
export function toSlotUserCommand({
  slotUser,
  preservedEnvNames,
  plainEnvs,
  command,
}: ToSlotUserCommandInput): string {
  const preserve =
    preservedEnvNames.length === 0 ? [] : [`--preserve-env=${preservedEnvNames.join(",")}`];
  const assignments = Object.entries(plainEnvs).map(
    ([name, value]) => `${name}=${toShellWord(value)}`,
  );
  return ["sudo", "-u", slotUser, ...preserve, "env", ...assignments, command].join(" ");
}

/** The last part of a command's stderr, short enough to store as an error. */
export function toStderrTail(stderr: string): string {
  return stderr.trim().slice(-CODE_REVIEW_ERROR_TAIL_CHARS);
}
