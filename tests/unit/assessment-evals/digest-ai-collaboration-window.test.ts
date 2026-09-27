import { beforeEach, describe, expect, test, vi } from "vitest";
import { EvidenceKeyRejection } from "@/lib/enums/assessment-evals";
import type { AiCollaborationDigest } from "@/lib/schemas";
import type { ReasoningWindowGroup } from "@/lib/types/assessment-evals";

const { createStructuredCompletion, loadAiCollaborationSessionWindows, storeAiCollaborationDigest } =
  vi.hoisted(() => ({
    createStructuredCompletion: vi.fn(),
    loadAiCollaborationSessionWindows: vi.fn(),
    storeAiCollaborationDigest: vi.fn(),
  }));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/ai/structured-completion", () => ({
  createStructuredCompletion,
}));
vi.mock("@/server/services/assessment-evals/load-ai-collaboration-session-windows", () => ({
  loadAiCollaborationSessionWindows,
}));
vi.mock("@/server/services/assessment-evals/store-ai-collaboration-digest", () => ({
  storeAiCollaborationDigest,
}));

const { digestAiCollaborationWindow } = await import(
  "@/server/services/assessment-evals/digest-ai-collaboration-window"
);

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const FIRST_PROMPT = "E:evt_1";
const SECOND_PROMPT = "E:evt_2";
const INVENTED = "E:evt_invented";

const WINDOWS: ReasoningWindowGroup = {
  windows: [
    {
      key: FIRST_PROMPT,
      text: `[${FIRST_PROMPT}] prompt: "add a queue"`,
      shownKeys: new Set([FIRST_PROMPT]),
      continuesTurn: false,
    },
    {
      key: SECOND_PROMPT,
      text: `[${SECOND_PROMPT}] prompt: "add retries"`,
      shownKeys: new Set([SECOND_PROMPT]),
      continuesTurn: false,
    },
  ],
  omittedWindowCount: 0,
};

const DIGEST_INPUT = {
  runId: "run_1",
  attempt: 1,
  assessmentId: "asmt_1",
  agentSessionId: "ses_1",
  windowKey: SECOND_PROMPT,
};

/** A digest whose asks cite `citations`, one item per list entry. */
function digestOf(...citations: string[][]): AiCollaborationDigest {
  return {
    goal: "Add retries.",
    asks: citations.map((keys) => ({ text: "Asked for retries.", citations: keys })),
    checks: [],
    overrides: [],
    failures: [],
    injectionNotes: [],
  };
}

/** A completion answering `data`. */
function completionOf(data: AiCollaborationDigest) {
  return { data, servingModel: "judge-model", servingProvider: "judge-provider" };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("digestAiCollaborationWindow", () => {
  beforeEach(() => {
    createStructuredCompletion.mockReset();
    storeAiCollaborationDigest.mockReset().mockResolvedValue(undefined);
    loadAiCollaborationSessionWindows.mockReset().mockResolvedValue(WINDOWS);
  });

  test("stores the window's digest, keeping only keys that window showed", async () => {
    createStructuredCompletion.mockResolvedValue(
      completionOf(digestOf([SECOND_PROMPT, FIRST_PROMPT], [INVENTED])),
    );

    expect(await digestAiCollaborationWindow(DIGEST_INPUT)).toBe(true);
    expect(createStructuredCompletion).toHaveBeenCalledTimes(1);
    expect(storeAiCollaborationDigest).toHaveBeenCalledWith(
      expect.objectContaining({
        window: { key: SECOND_PROMPT, ordinal: 1 },
        modelId: "judge-model",
        digest: expect.objectContaining({
          asks: [{ text: "Asked for retries.", citations: [SECOND_PROMPT] }],
        }),
      }),
    );
  });

  test("retries once, naming the keys, when every item lost its citations", async () => {
    createStructuredCompletion
      .mockResolvedValueOnce(completionOf(digestOf([INVENTED])))
      .mockResolvedValueOnce(completionOf(digestOf([SECOND_PROMPT])));

    expect(await digestAiCollaborationWindow(DIGEST_INPUT)).toBe(true);
    expect(createStructuredCompletion).toHaveBeenCalledTimes(2);
    const retryMessages = createStructuredCompletion.mock.calls[1]?.[0].messages;
    expect(retryMessages[1].content).toContain(
      `"${INVENTED}" · ${EvidenceKeyRejection.NotShown}`,
    );
  });

  test("stores nothing after two attempts that cite nothing shown", async () => {
    createStructuredCompletion.mockResolvedValue(completionOf(digestOf([INVENTED])));

    expect(await digestAiCollaborationWindow(DIGEST_INPUT)).toBe(false);
    expect(createStructuredCompletion).toHaveBeenCalledTimes(2);
    expect(storeAiCollaborationDigest).not.toHaveBeenCalled();
  });

  test("makes no model call for a window the session no longer has", async () => {
    expect(
      await digestAiCollaborationWindow({ ...DIGEST_INPUT, windowKey: "E:evt_gone" }),
    ).toBe(false);
    expect(createStructuredCompletion).not.toHaveBeenCalled();
  });
});
