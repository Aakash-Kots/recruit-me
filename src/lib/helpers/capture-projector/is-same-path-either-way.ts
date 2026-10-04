import { isSameEditPath } from "@/lib/helpers/harness/is-same-edit-path";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Either side can be the hook-relative one, so the match is tried both ways.
/** Whether two paths, each repository- or cwd-relative, name the same file. */
export function isSamePathEitherWay(left: string, right: string): boolean {
  return isSameEditPath(left, right) || isSameEditPath(right, left);
}
