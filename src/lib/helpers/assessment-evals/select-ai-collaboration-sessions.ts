import { ASSESSMENT_EVAL_AI_MAX_SESSIONS } from "@/lib/constants/assessment-evals";
import type {
  AiCollaborationSessionCandidate,
  AiCollaborationSessionList,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The most-prompted sessions carry the most collaboration to judge; a tie goes to
// the earlier session, and the id breaks any remaining tie so a replay agrees.
/** Choose the prompted sessions a run digests, capped, and count the ones left out. */
export function selectAiCollaborationSessions(
  candidates: AiCollaborationSessionCandidate[],
): AiCollaborationSessionList {
  const prompted = candidates
    .filter((candidate) => candidate.promptCount > 0)
    .toSorted(
      (left, right) =>
        right.promptCount - left.promptCount ||
        left.createdAt.getTime() - right.createdAt.getTime() ||
        left.agentSessionId.localeCompare(right.agentSessionId),
    );
  const kept = prompted.slice(0, ASSESSMENT_EVAL_AI_MAX_SESSIONS);

  return {
    sessions: kept.map(({ agentSessionId, promptCount }) => ({
      agentSessionId,
      promptCount,
    })),
    omittedSessionCount: prompted.length - kept.length,
    unpromptedSessionCount: candidates.length - prompted.length,
    promptCount: prompted.reduce((total, candidate) => total + candidate.promptCount, 0),
  };
}
