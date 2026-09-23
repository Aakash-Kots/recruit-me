import type { CaptureConfigCommitNode } from "@/lib/types/github";
import type { CaptureConfigChange } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PickCaptureConfigChangeInput = {
  /** Every commit the path-filtered histories returned, across all config paths. */
  commits: readonly CaptureConfigCommitNode[];
  captureSettingsSha: string;
  /** The settings commit's own date, or null when the ref cannot reach it. */
  baselineCommittedAt: string | null;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The settings commit itself touches the config, and a template may have touched
// a local settings file or hooks directory before it, so only a commit strictly
// newer than the baseline counts; with no baseline date nothing can be judged.
/** The newest commit after the capture baseline that touched capture config, or null. */
export function pickCaptureConfigChange({
  commits,
  captureSettingsSha,
  baselineCommittedAt,
}: PickCaptureConfigChangeInput): CaptureConfigChange | null {
  if (baselineCommittedAt === null) return null;
  const baselineTime = Date.parse(baselineCommittedAt);

  const newest = commits
    .filter(
      (commit) =>
        commit.oid !== captureSettingsSha &&
        Date.parse(commit.committedDate) > baselineTime,
    )
    .toSorted(
      (left, right) =>
        Date.parse(right.committedDate) - Date.parse(left.committedDate),
    )[0];

  return newest
    ? { sha: newest.oid, modifiedAt: new Date(newest.committedDate) }
    : null;
}
