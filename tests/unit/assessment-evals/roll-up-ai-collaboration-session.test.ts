import { beforeEach, describe, expect, test, vi } from "vitest";
import type { AiCollaborationDigest } from "@/lib/schemas";

const { createStructuredCompletion, storeAiCollaborationDigest } = vi.hoisted(() => ({
  createStructuredCompletion: vi.fn(),
  storeAiCollaborationDigest: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/ai/structured-completion", () => ({
  createStructuredCompletion,
}));
vi.mock("@/server/services/assessment-evals/store-ai-collaboration-digest", () => ({
  storeAiCollaborationDigest,
}));

const { rollUpAiCollaborationSession } = await import(
  "@/server/services/assessment-evals/roll-up-ai-collaboration-session"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WindowRow = {
  digest: AiCollaborationDigest;
  modelId: string;
  providerSlug: string | null;
};

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const FIRST_PROMPT = "E:evt_1";
const LATER_PROMPT = "E:evt_9";
const UNCITED_BY_ANY_WINDOW = "E:evt_5";

/** A digest whose asks cite `citations`, one item per list entry. */
function digestOf(...citations: string[][]): AiCollaborationDigest {
  return {
    goal: "Add the queue.",
    asks: citations.map((keys) => ({ text: "Asked for a queue.", citations: keys })),
    checks: [],
    overrides: [],
    failures: [],
    injectionNotes: [],
  };
}

/** A stored window digest row from the window model. */
function rowOf(digest: AiCollaborationDigest): WindowRow {
  return { digest, modelId: "window-model", providerSlug: "window-provider" };
}

/** A database whose window-digest select resolves to `rows`. */
function databaseWith(rows: WindowRow[]) {
  const orderBy = vi.fn().mockResolvedValue(rows);
  const chain = { from: () => chain, where: () => chain, orderBy };
  return { select: () => chain } as never;
}

const ROLLUP_INPUT = {
  runId: "run_1",
  attempt: 1,
  assessmentId: "asmt_1",
  agentSessionId: "ses_1",
  totalWindowCount: 3,
};

/** A completion answering `data`. */
function completionOf(data: AiCollaborationDigest) {
  return { data, servingModel: "rollup-model", servingProvider: "rollup-provider" };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("rollUpAiCollaborationSession", () => {
  beforeEach(() => {
    createStructuredCompletion.mockReset();
    storeAiCollaborationDigest.mockReset().mockResolvedValue(undefined);
  });

  test("copies a lone window digest as the session digest with no model call", async () => {
    const digest = digestOf([FIRST_PROMPT]);

    const isRolledUp = await rollUpAiCollaborationSession({
      ...ROLLUP_INPUT,
      totalWindowCount: 1,
      database: databaseWith([rowOf(digest)]),
    });

    expect(isRolledUp).toBe(true);
    expect(createStructuredCompletion).not.toHaveBeenCalled();
    expect(storeAiCollaborationDigest).toHaveBeenCalledWith(
      expect.objectContaining({ window: null, digest, modelId: "window-model" }),
    );
  });

  test("keeps only keys a window digest cited, and notes the missing part", async () => {
    createStructuredCompletion.mockResolvedValue(
      completionOf(digestOf([FIRST_PROMPT, UNCITED_BY_ANY_WINDOW], [LATER_PROMPT])),
    );

    const isRolledUp = await rollUpAiCollaborationSession({
      ...ROLLUP_INPUT,
      database: databaseWith([rowOf(digestOf([FIRST_PROMPT])), rowOf(digestOf([LATER_PROMPT]))]),
    });

    expect(isRolledUp).toBe(true);
    expect(createStructuredCompletion.mock.calls[0]?.[0].messages[1].content).toContain(
      "1 part(s) of this session have no digest",
    );
    expect(storeAiCollaborationDigest).toHaveBeenCalledWith(
      expect.objectContaining({
        window: null,
        modelId: "rollup-model",
        digest: expect.objectContaining({
          asks: [
            { text: "Asked for a queue.", citations: [FIRST_PROMPT] },
            { text: "Asked for a queue.", citations: [LATER_PROMPT] },
          ],
        }),
      }),
    );
  });

  test("stores nothing for a session with no window digests", async () => {
    expect(
      await rollUpAiCollaborationSession({ ...ROLLUP_INPUT, database: databaseWith([]) }),
    ).toBe(false);
    expect(storeAiCollaborationDigest).not.toHaveBeenCalled();
  });
});
