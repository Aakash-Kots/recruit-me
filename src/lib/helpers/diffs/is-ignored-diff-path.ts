import {
  DIFF_IGNORED_PATHS,
  DIFF_IGNORED_SUFFIXES,
} from "@/lib/constants/diffs";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Segment-aware rather than a raw substring test, so `dist/` never swallows a
// path like `redistribute/config.ts`; the daemon filters authoritatively too.
/** Whether a diff drops a path as generated, vendored, minified, or binary. */
export function isIgnoredDiffPath(path: string): boolean {
  const lower = path.toLowerCase();
  if (DIFF_IGNORED_SUFFIXES.some((suffix) => lower.endsWith(suffix))) {
    return true;
  }

  const segments = path.split("/");
  const basename = segments[segments.length - 1] ?? "";
  return DIFF_IGNORED_PATHS.some((entry) =>
    entry.endsWith("/") ? segments.includes(entry.slice(0, -1)) : basename === entry,
  );
}
