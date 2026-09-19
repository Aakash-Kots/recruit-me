import { HARNESS_DIFF_REVIEW_WINDOW_MS } from "@/lib/constants/harness";
import {
  AssessmentSessionEventKind,
  DiffRefreshReason,
  DwellTransitionKind,
} from "@/lib/enums/workbench";
import type {
  DwellTransition,
  TimedSessionEventDraft,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A diff segment that closed, carrying its length and the moment it ended. */
type EndedDwell = Extract<DwellTransition, { kind: DwellTransitionKind.Ended }>;

/** A closed diff-panel segment and the last turn the harness reported completing. */
export type DiffPanelReading = {
  transition: EndedDwell;
  worktreeId: string;
  lastTurnCompletedAt: string | null;
};

/** A closed per-file diff segment and the file it dwelled on. */
export type DiffFileReading = {
  transition: EndedDwell;
  worktreeId: string;
  path: string;
};

/** When a diff segment began and the last turn, deciding its review attribution. */
export type ResolveDiffStartedAfterInput = {
  dwellStartedAtMs: number;
  lastTurnCompletedAt: string | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A dwell that begins within the window after a turn finished is the candidate
// reviewing that turn's output, which is what the review-after-turn rate counts.
/** Tag a dwell that opened just after a turn as reviewing it, else leave it untagged. */
export function resolveDiffStartedAfter({
  dwellStartedAtMs,
  lastTurnCompletedAt,
}: ResolveDiffStartedAfterInput): DiffRefreshReason | null {
  if (lastTurnCompletedAt === null) return null;

  const sinceTurnMs = dwellStartedAtMs - Date.parse(lastTurnCompletedAt);
  return sinceTurnMs >= 0 && sinceTurnMs <= HARNESS_DIFF_REVIEW_WINDOW_MS
    ? DiffRefreshReason.TurnCompleted
    : null;
}

/** Map one closed diff-panel segment to a diff-panel-dwell draft. */
export function toDiffPanelDwellDraft({
  transition,
  worktreeId,
  lastTurnCompletedAt,
}: DiffPanelReading): TimedSessionEventDraft {
  return {
    draft: {
      kind: AssessmentSessionEventKind.DiffPanelDwell,
      worktreeId,
      agentSessionId: null,
      payload: {
        ms: transition.dwellMs,
        startedAfter: resolveDiffStartedAfter({
          dwellStartedAtMs: transition.at - transition.dwellMs,
          lastTurnCompletedAt,
        }),
      },
    },
    occurredAt: new Date(transition.at),
  };
}

/** Map one closed per-file diff segment to a diff-file-viewed draft. */
export function toDiffFileViewedDraft({
  transition,
  worktreeId,
  path,
}: DiffFileReading): TimedSessionEventDraft {
  return {
    draft: {
      kind: AssessmentSessionEventKind.DiffFileViewed,
      worktreeId,
      agentSessionId: null,
      payload: { path, ms: transition.dwellMs },
    },
    occurredAt: new Date(transition.at),
  };
}
