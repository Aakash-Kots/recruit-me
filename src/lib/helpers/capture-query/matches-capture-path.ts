// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MatchesCapturePathInput = {
  path: string;
  /** A file, or a directory with or without its trailing slash. */
  query: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A directory matches only at a segment boundary, so `src/lib` finds
// `src/lib/a.ts` but not `src/library.ts`.
/** Whether a captured path is the queried file or sits under the queried directory. */
export function matchesCapturePath({
  path,
  query,
}: MatchesCapturePathInput): boolean {
  const directory = query.endsWith("/") ? query.slice(0, -1) : query;
  return path === directory || path.startsWith(`${directory}/`);
}
