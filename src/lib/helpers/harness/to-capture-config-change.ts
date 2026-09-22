import type { CaptureConfigChange } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToCaptureConfigChangeInput = {
  captureConfigModifiedSha: string | null;
  captureConfigModifiedAt: Date | null;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The two columns are written together, so either being null means no change.
/** Pair a repository's capture-config change columns into one change, or null. */
export function toCaptureConfigChange({
  captureConfigModifiedSha,
  captureConfigModifiedAt,
}: ToCaptureConfigChangeInput): CaptureConfigChange | null {
  if (captureConfigModifiedSha === null || captureConfigModifiedAt === null) {
    return null;
  }
  return { sha: captureConfigModifiedSha, modifiedAt: captureConfigModifiedAt };
}
