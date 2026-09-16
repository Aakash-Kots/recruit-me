import type { CandidateCallGroups, CandidateCallView } from "@/lib/types/calls";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SplitCandidateCallsInput = {
  calls: CandidateCallView[];
  /** Passed in rather than read, so a page renders the same twice. */
  now: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MILLISECONDS_PER_MINUTE = 60_000;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Split on the clock rather than on the status, so the candidate is never
// shown the difference between a call the workspace closed out and one it
// simply left open.
/** Group a candidate's calls into what has not ended yet, so Join outlives the start, and what has. */
export function splitCandidateCalls({
  calls,
  now,
}: SplitCandidateCallsInput): CandidateCallGroups {
  const boundary = now.getTime();
  const upcoming = calls
    .filter((call) => call.scheduledAt.getTime() + call.durationMinutes * MILLISECONDS_PER_MINUTE > boundary)
    .sort((left, right) => left.scheduledAt.getTime() - right.scheduledAt.getTime());
  const past = calls
    .filter((call) => call.scheduledAt.getTime() + call.durationMinutes * MILLISECONDS_PER_MINUTE <= boundary)
    .sort((left, right) => right.scheduledAt.getTime() - left.scheduledAt.getTime());

  return { upcoming, past };
}
