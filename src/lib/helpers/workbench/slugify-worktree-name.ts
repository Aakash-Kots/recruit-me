import { WORKBENCH_WORKTREE_SLUG_MAX_CHARS } from "@/lib/constants/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A name that slugifies to nothing (only symbols, or empty) still needs a branch,
// so it falls back to this base and gains a uniqueness suffix like any other.
const WORKTREE_SLUG_FALLBACK = "worktree";

// U+0300–U+036F: the combining diacritical marks NFKD splits accents into.
const COMBINING_MARKS_PATTERN = /[̀-ͯ]/g;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A display name reduced to a lowercase, hyphenated, length-capped ASCII base slug. */
export function slugifyWorktreeName(name: string): string {
  const ascii = name
    .normalize("NFKD")
    .replace(COMBINING_MARKS_PATTERN, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  const capped = ascii
    .slice(0, WORKBENCH_WORKTREE_SLUG_MAX_CHARS)
    .replace(/-+$/g, "");

  return capped.length > 0 ? capped : WORKTREE_SLUG_FALLBACK;
}
