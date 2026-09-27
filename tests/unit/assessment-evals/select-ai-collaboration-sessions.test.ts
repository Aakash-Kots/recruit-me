import { describe, expect, test } from "vitest";
import { ASSESSMENT_EVAL_AI_MAX_SESSIONS } from "@/lib/constants/assessment-evals";
import { selectAiCollaborationSessions } from "@/lib/helpers/assessment-evals/select-ai-collaboration-sessions";
import type { AiCollaborationSessionCandidate } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

/** A session created `minute` minutes into the assessment with `promptCount` prompts. */
function sessionOf(
  agentSessionId: string,
  promptCount: number,
  minute: number,
): AiCollaborationSessionCandidate {
  return {
    agentSessionId,
    promptCount,
    createdAt: new Date(Date.UTC(2026, 8, 1, 10, minute)),
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("selectAiCollaborationSessions", () => {
  test("ranks by prompt count, breaking ties toward the earlier session", () => {
    const list = selectAiCollaborationSessions([
      sessionOf("late", 3, 30),
      sessionOf("busy", 8, 20),
      sessionOf("early", 3, 10),
    ]);

    expect(list.sessions.map((session) => session.agentSessionId)).toEqual([
      "busy",
      "early",
      "late",
    ]);
    expect(list.promptCount).toBe(14);
  });

  test("leaves out sessions with no prompt and counts them", () => {
    const list = selectAiCollaborationSessions([
      sessionOf("prompted", 2, 0),
      sessionOf("subagent", 0, 1),
    ]);

    expect(list.sessions).toEqual([{ agentSessionId: "prompted", promptCount: 2 }]);
    expect(list.unpromptedSessionCount).toBe(1);
    expect(list.omittedSessionCount).toBe(0);
  });

  test("caps the sessions and counts the ones dropped, still totalling their prompts", () => {
    const candidates = Array.from({ length: ASSESSMENT_EVAL_AI_MAX_SESSIONS + 2 }, (_, index) =>
      sessionOf(`s${index}`, 1, index),
    );

    const list = selectAiCollaborationSessions(candidates);

    expect(list.sessions).toHaveLength(ASSESSMENT_EVAL_AI_MAX_SESSIONS);
    expect(list.omittedSessionCount).toBe(2);
    expect(list.promptCount).toBe(ASSESSMENT_EVAL_AI_MAX_SESSIONS + 2);
    expect(list.sessions.at(-1)?.agentSessionId).toBe(`s${ASSESSMENT_EVAL_AI_MAX_SESSIONS - 1}`);
  });

  test("returns nothing to digest when no session was prompted", () => {
    const list = selectAiCollaborationSessions([sessionOf("idle", 0, 0)]);

    expect(list).toEqual({
      sessions: [],
      omittedSessionCount: 0,
      unpromptedSessionCount: 1,
      promptCount: 0,
    });
  });
});
