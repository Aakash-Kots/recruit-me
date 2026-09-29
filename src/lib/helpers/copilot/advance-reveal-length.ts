import {
  COPILOT_REVEAL_DRAIN_LAG_MS,
  COPILOT_REVEAL_MAX_LAG_MS,
  COPILOT_REVEAL_MIN_CHARS_PER_SECOND,
} from "@/lib/constants/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AdvanceRevealLengthInput = {
  /** Characters on screen so far; fractional, so slow frames still accrue progress. */
  revealedLength: number;
  /** Characters that have arrived. */
  targetLength: number;
  elapsedMs: number;
  /** False once the answer is complete, when the backlog drains faster. */
  isStreaming: boolean;
};

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// The pace scales with the backlog, so a burst drains within the lag budget
// instead of landing all at once, and the floor pace finishes the tail.
/** How many characters of a streamed answer to show after one more animation frame. */
export function advanceRevealLength({
  revealedLength,
  targetLength,
  elapsedMs,
  isStreaming,
}: AdvanceRevealLengthInput): number {
  const backlog = targetLength - revealedLength;
  if (backlog <= 0) return targetLength;
  const lagMs = isStreaming
    ? COPILOT_REVEAL_MAX_LAG_MS
    : COPILOT_REVEAL_DRAIN_LAG_MS;
  const charsPerSecond = Math.max(
    COPILOT_REVEAL_MIN_CHARS_PER_SECOND,
    (backlog * 1_000) / lagMs,
  );
  return Math.min(
    targetLength,
    revealedLength + (charsPerSecond * elapsedMs) / 1_000,
  );
}
