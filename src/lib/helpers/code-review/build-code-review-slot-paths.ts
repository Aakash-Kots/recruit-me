import { CODE_REVIEW_ROOT } from "@/lib/constants/code-review";
import type { CodeReviewSlotPaths } from "@/lib/types/code-review";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The job and answer files sit beside the repo, not in it, so the agent never
// reads its own instructions as candidate code.
/** Every path of one review slot, rooted at `root` (the VM's review root by default). */
export function buildCodeReviewSlotPaths(
  slotIndex: number,
  root: string = CODE_REVIEW_ROOT,
): CodeReviewSlotPaths {
  const slotRoot = `${root}/${slotIndex}`;
  const out = `${slotRoot}/out`;
  return {
    root: slotRoot,
    repo: `${slotRoot}/repo`,
    out,
    xdg: `${slotRoot}/xdg`,
    quarantine: `${slotRoot}/quarantine`,
    jobFile: `${out}/job.json`,
    systemFile: `${out}/system.md`,
    reportFile: `${out}/report.json`,
    citedFilesFile: `${out}/cited-files.json`,
    outcomeFile: `${out}/outcome.json`,
  };
}
