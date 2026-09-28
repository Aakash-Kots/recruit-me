// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DEV_NULL = "/dev/null";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Git names both sides a/ and b/; /dev/null stands for the missing side.
/** A file name from a git diff header as a repo path, or null for the side that does not exist. */
export function toGitDiffPath(fileName: string | undefined): string | null {
  if (fileName === undefined || fileName === DEV_NULL) return null;
  return fileName.replace(/^[ab]\//, "");
}
