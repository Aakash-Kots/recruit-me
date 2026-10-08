import { TEST_FILE_PATH_PATTERNS } from "@/lib/constants/test-files";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Whether a repo-relative path holds tests. */
export function isTestFilePath(path: string): boolean {
  return TEST_FILE_PATH_PATTERNS.some((pattern) => pattern.test(path));
}
