import {
  ASSESSMENT_EVAL_PROCESS_REWRITE_RUN_MIN,
  ASSESSMENT_EVAL_PROCESS_REWRITE_WINDOW_MS,
} from "@/lib/constants/assessment-evals";
import type {
  CommitTimeAnomalies,
  CommitTimes,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Commit times are author-controlled and a rebase or squash rewrites them, so
// a run of near-identical times reads as rewritten history, not a work burst.
/** Flag each commit, in compare order, whose commit time looks reordered or rewritten. */
export function flagCommitTimeAnomalies(
  commits: readonly CommitTimes[],
): CommitTimeAnomalies[] {
  const times = commits.map((commit) => commit.committedAt.getTime());

  // Each commit joins the run before it while it stays within the window of that
  // run's first commit, so a run's whole spread is bounded, not just each gap.
  const runStarts = times.reduce<number[]>((starts, time, index) => {
    const previousStart = starts[index - 1];
    const startTime = previousStart === undefined ? undefined : times[previousStart];
    const isInRun =
      previousStart !== undefined &&
      startTime !== undefined &&
      Math.abs(time - startTime) <= ASSESSMENT_EVAL_PROCESS_REWRITE_WINDOW_MS;
    return [...starts, isInRun ? previousStart : index];
  }, []);

  return times.map((time, index) => {
    const previous = times[index - 1];
    const runLength = runStarts.filter((start) => start === runStarts[index]).length;
    return {
      isTimeBeforePrevious: previous !== undefined && time < previous,
      isPossiblyRewritten: runLength >= ASSESSMENT_EVAL_PROCESS_REWRITE_RUN_MIN,
    };
  });
}
