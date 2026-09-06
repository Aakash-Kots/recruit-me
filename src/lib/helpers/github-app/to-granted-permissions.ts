import type { GithubGrantedPermissions } from "@/lib/types/github-app";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Not a Zod schema because services may not import Zod, and not a cast because
// `jsonb().$type<T>()` asserts without checking: GitHub adds permission names
// and levels without notice, and an unchecked cast would store whatever arrives.
/** Keep only the string-valued entries of a permission map GitHub returned. */
export function toGrantedPermissions(value: unknown): GithubGrantedPermissions {
  if (typeof value !== "object" || value === null) return {};

  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}
