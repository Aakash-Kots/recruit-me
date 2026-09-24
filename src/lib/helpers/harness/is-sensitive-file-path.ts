import { HARNESS_SENSITIVE_FILE_PATTERNS } from "@/lib/constants/harness";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A basename glob (`.env*`, `*.pem`) becomes an anchored regex, so a credential
// file is matched wherever in the tree it sits.
function matchesSensitivePattern(basename: string): boolean {
  return HARNESS_SENSITIVE_FILE_PATTERNS.some((pattern) => {
    const source = pattern
      .split("*")
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*");
    return new RegExp(`^${source}$`).test(basename);
  });
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Whether a file's basename marks it as a credential whose contents are never stored. */
export function isSensitiveFilePath(path: string | null): boolean {
  if (path === null) return false;
  const basename = path.split("/").at(-1) ?? path;
  return matchesSensitivePattern(basename);
}
