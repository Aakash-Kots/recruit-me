import type { ChangedLineRange } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The single-character escapes git writes inside a C-quoted path. */
const C_QUOTE_ESCAPES: Readonly<Record<string, number>> = {
  a: 7,
  b: 8,
  t: 9,
  n: 10,
  v: 11,
  f: 12,
  r: 13,
  '"': 34,
  "\\": 92,
};

const HUNK_HEADER_PATTERN = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Git quotes a path holding non-ASCII or control bytes, writing each byte as an
// octal escape, so the bytes are rebuilt before decoding them as UTF-8.
/** A path as git printed it, with C quoting undone. */
function unquoteGitPath(printed: string): string {
  if (!printed.startsWith('"') || !printed.endsWith('"')) return printed;
  const encoder = new TextEncoder();
  const bytes = [...printed.slice(1, -1).matchAll(/\\([0-7]{3}|[\s\S])|[^\\]+/g)].flatMap(
    ([whole, escape]) => {
      if (escape === undefined) return [...encoder.encode(whole)];
      if (/^[0-7]{3}$/.test(escape)) return [Number.parseInt(escape, 8)];
      return [C_QUOTE_ESCAPES[escape] ?? escape.charCodeAt(0)];
    },
  );
  return new TextDecoder().decode(new Uint8Array(bytes));
}

// Git appends a tab to a `+++` path that contains a space.
/** The head-side path a file section's `+++` line names, or null for a deleted file. */
function toHeadPath(targetLine: string): string | null {
  const printed = targetLine.slice("+++ ".length).replace(/\t$/, "");
  if (printed === "/dev/null") return null;
  const path = unquoteGitPath(printed);
  return path.startsWith("b/") ? path.slice("b/".length) : path;
}

/** The head-side lines one `@@` header adds or changes, or null for a pure deletion. */
function toChangedLineRange(line: string): ChangedLineRange | null {
  const match = HUNK_HEADER_PATTERN.exec(line);
  if (match === null || match[1] === undefined) return null;
  const start = Number(match[1]);
  const count = match[2] === undefined ? 1 : Number(match[2]);
  return count === 0 ? null : { start, end: start + count - 1 };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Every body line of a diff carries a +, - or space marker, so only headers can
// begin with `diff --git`, `+++ ` before the first hunk, or `@@`.
/** The head-side line ranges each changed file adds or changes, from `git diff -U0` output. */
export function parseChangedLineRanges(
  unifiedZeroDiff: string,
): ReadonlyMap<string, ChangedLineRange[]> {
  const sections = unifiedZeroDiff.split(/^diff --git /m).slice(1);
  return new Map(
    sections.flatMap((section): [string, ChangedLineRange[]][] => {
      const lines = section.split("\n");
      const firstHunkIndex = lines.findIndex((line) => line.startsWith("@@"));
      const headerLines = firstHunkIndex === -1 ? lines : lines.slice(0, firstHunkIndex);
      const targetLine = headerLines.find((line) => line.startsWith("+++ "));
      const path = targetLine === undefined ? null : toHeadPath(targetLine);
      if (path === null) return [];
      const ranges = lines.flatMap((line) => {
        const range = toChangedLineRange(line);
        return range === null ? [] : [range];
      });
      return [[path, ranges]];
    }),
  );
}
