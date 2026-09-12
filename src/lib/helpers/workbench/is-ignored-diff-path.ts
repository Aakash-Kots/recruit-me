import {
  WORKBENCH_DIFF_BINARY_EXTENSIONS,
  WORKBENCH_DIFF_IGNORED_PATHS,
} from "@/lib/constants/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Segment-aware rather than a raw substring test, so `dist/` never swallows a
// path like `redistribute/config.ts`; the daemon filters authoritatively too.
/** Whether the diff panel drops a path as generated, vendored, or binary. */
export function isIgnoredDiffPath(path: string): boolean {
  const lower = path.toLowerCase();
  if (WORKBENCH_DIFF_BINARY_EXTENSIONS.some((extension) => lower.endsWith(extension))) {
    return true;
  }

  const segments = path.split("/");
  const basename = segments[segments.length - 1] ?? "";
  return WORKBENCH_DIFF_IGNORED_PATHS.some((entry) =>
    entry.endsWith("/") ? segments.includes(entry.slice(0, -1)) : basename === entry,
  );
}
