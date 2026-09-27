import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  AiCollaborationWindowDigestOutcome,
  EvidenceKeyRejection,
} from "@/lib/enums/assessment-evals";
import type { AiCollaborationDigest } from "@/lib/schemas";
import type {
  AiCollaborationSessionWindows,
  AiCollaborationWindowBounds,
  ReasoningWindow,
} from "@/lib/types/assessment-evals";

const {
  createStructuredCompletion,
  loadAiCollaborationSessionWindows,
  loadAiCollaborationWindow,
  storeAiCollaborationDigest,
} = vi.hoisted(() => ({
  createStructuredCompletion: vi.fn(),
  loadAiCollaborationSessionWindows: vi.fn(),
  loadAiCollaborationWindow: vi.fn(),
  storeAiCollaborationDigest: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/ai/structured-completion", () => ({
  createStructuredCompletion,
}));
vi.mock("@/server/services/assessment-evals/load-ai-collaboration-session-windows", () => ({
  loadAiCollaborationSessionWindows,
}));
vi.mock("@/server/services/assessment-evals/load-ai-collaboration-window", () => ({
  loadAiCollaborationWindow,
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

const FIRST_WINDOW: ReasoningWindow = {
  key: FIRST_PROMPT,
  text: `[${FIRST_PROMPT}] prompt: "add a queue"`,
  shownKeys: new Set([FIRST_PROMPT]),
  continuesTurn: false,
  nextKey: SECOND_PROMPT,
};

const SECOND_WINDOW: ReasoningWindow = {
  key: SECOND_PROMPT,
  text: `[${SECOND_PROMPT}] prompt: "add retries"`,
  shownKeys: new Set([SECOND_PROMPT]),
  continuesTurn: false,
  nextKey: null,
};

const SECOND_BOUNDS: AiCollaborationWindowBounds = {
  key: SECOND_PROMPT,
  startAt: "2026-09-26T10:01:00.000Z",
  endKey: null,
  endAt: null,
  lineCount: 1,
  charCount: SECOND_WINDOW.text.length,
  continuesTurn: false,
};

const WATERMARK = {
  worktreeId: "wt_1",
  spanStartAt: "2026-09-26T10:00:00.000Z",
  spanEndAt: "2026-09-26T10:01:00.000Z",
  recordedThroughAt: "2026-09-26T10:02:00.000Z",
  hasTranscriptToolCalls: false,
};

const SESSION_WINDOWS: AiCollaborationSessionWindows = {
  windows: [FIRST_WINDOW, SECOND_WINDOW],
  omittedWindowCount: 0,
  bounds: [],
  watermark: WATERMARK,
};

const DIGEST_INPUT = {
  runId: "run_1",
  attempt: 1,
  assessmentId: "asmt_1",
  agentSessionId: "ses_1",
  watermark: WATERMARK,
  bounds: SECOND_BOUNDS,
  windowNumber: 2,
  windowCount: 2,
  omittedWindowCount: 3,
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
    loadAiCollaborationWindow.mockReset().mockResolvedValue(SECOND_WINDOW);
    loadAiCollaborationSessionWindows.mockReset().mockResolvedValue(SESSION_WINDOWS);
  });

  test("stores the window's digest at the list's place, keeping only keys that window showed", async () => {
    createStructuredCompletion.mockResolvedValue(
      completionOf(digestOf([SECOND_PROMPT, FIRST_PROMPT], [INVENTED])),
    );

    expect(await digestAiCollaborationWindow(DIGEST_INPUT)).toBe(
      AiCollaborationWindowDigestOutcome.Digested,
    );
    expect(loadAiCollaborationSessionWindows).not.toHaveBeenCalled();
    expect(createStructuredCompletion).toHaveBeenCalledTimes(1);
    expect(createStructuredCompletion.mock.calls[0]?.[0].messages[1].content).toContain(
      "This is part 2 of 2 of the session.",
    );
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

  test("reads the whole session under the watermark when the bounded render misses", async () => {
    loadAiCollaborationWindow.mockResolvedValue(null);
    createStructuredCompletion.mockResolvedValue(completionOf(digestOf([SECOND_PROMPT])));

    expect(await digestAiCollaborationWindow(DIGEST_INPUT)).toBe(
      AiCollaborationWindowDigestOutcome.DigestedFromFullLoad,
    );
    expect(loadAiCollaborationSessionWindows).toHaveBeenCalledWith(
      expect.objectContaining({ agentSessionId: "ses_1", watermark: WATERMARK }),
    );
    expect(storeAiCollaborationDigest).toHaveBeenCalledWith(
      expect.objectContaining({ window: { key: SECOND_PROMPT, ordinal: 1 } }),
    );
  });

  test("retries once, naming the keys, when every item lost its citations", async () => {
    createStructuredCompletion
      .mockResolvedValueOnce(completionOf(digestOf([INVENTED])))
      .mockResolvedValueOnce(completionOf(digestOf([SECOND_PROMPT])));

    expect(await digestAiCollaborationWindow(DIGEST_INPUT)).toBe(
      AiCollaborationWindowDigestOutcome.Digested,
    );
    expect(createStructuredCompletion).toHaveBeenCalledTimes(2);
    const retryMessages = createStructuredCompletion.mock.calls[1]?.[0].messages;
    expect(retryMessages[1].content).toContain(
      `"${INVENTED}" · ${EvidenceKeyRejection.NotShown}`,
    );
  });

  test("stores nothing after two attempts that cite nothing shown", async () => {
    createStructuredCompletion.mockResolvedValue(completionOf(digestOf([INVENTED])));

    expect(await digestAiCollaborationWindow(DIGEST_INPUT)).toBe(
      AiCollaborationWindowDigestOutcome.CitationsRejected,
    );
    expect(createStructuredCompletion).toHaveBeenCalledTimes(2);
    expect(storeAiCollaborationDigest).not.toHaveBeenCalled();
  });

  test("makes no model call for a window neither read finds", async () => {
    loadAiCollaborationWindow.mockResolvedValue(null);

    expect(
      await digestAiCollaborationWindow({
        ...DIGEST_INPUT,
        bounds: { ...SECOND_BOUNDS, key: "E:evt_gone" },
      }),
    ).toBe(AiCollaborationWindowDigestOutcome.WindowNotFound);
    expect(createStructuredCompletion).not.toHaveBeenCalled();
  });
});
