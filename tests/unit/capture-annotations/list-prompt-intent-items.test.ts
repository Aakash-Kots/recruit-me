import { describe, expect, test } from "vitest";
import { CAPTURE_ANNOTATION_REPLY_CONTEXT_CHARS } from "@/lib/constants/capture";
import { AgentTurnOutcome } from "@/lib/enums/capture";
import { CaptureBodyMissingError } from "@/lib/errors/capture";
import { listPromptIntentItems } from "@/lib/helpers/capture-annotations/list-prompt-intent-items";
import { toPromptIntentItem } from "@/lib/helpers/capture-annotations/to-prompt-intent-item";
import { freezeSessionRecord } from "@/lib/helpers/session-record/freeze-session-record";
import { toSessionRecord } from "@/lib/helpers/session-record/to-session-record";
import type { AgentTurnRow } from "@/lib/types/capture";
import type { SessionRecord } from "@/lib/types/session-record";
import { toSessionRecordInputs } from "../session-record/_session-record-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TurnOverrides = Pick<
  AgentTurnRow,
  "id" | "sessionId" | "ordinal" | "outcome" | "finalReplySha256"
>;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The scenario's record with its turns swapped for a hand-built set, in the given order.
async function toRecordWithTurns(
  turns: readonly TurnOverrides[],
): Promise<SessionRecord> {
  const record = toSessionRecord(
    await freezeSessionRecord(await toSessionRecordInputs()),
  );
  const [template] = record.turns;
  if (template === undefined) throw new Error("The scenario has no turn");
  return {
    ...record,
    turns: turns.map((turn) => ({
      ...template,
      ...turn,
      promptSha256: `prompt-${turn.id}`,
    })),
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listPromptIntentItems", () => {
  test("skips blocked prompts and pairs each prompt with its own session's last reply", async () => {
    const record = await toRecordWithTurns([
      {
        id: "b-1",
        sessionId: "session-b",
        ordinal: 1,
        outcome: AgentTurnOutcome.Completed,
        finalReplySha256: "reply-b-1",
      },
      {
        id: "a-1",
        sessionId: "session-a",
        ordinal: 1,
        outcome: AgentTurnOutcome.Completed,
        finalReplySha256: "reply-a-1",
      },
      {
        id: "a-2",
        sessionId: "session-a",
        ordinal: 2,
        outcome: AgentTurnOutcome.Blocked,
        finalReplySha256: null,
      },
      {
        id: "a-3",
        sessionId: "session-a",
        ordinal: 3,
        outcome: AgentTurnOutcome.Interrupted,
        finalReplySha256: null,
      },
    ]);

    expect(listPromptIntentItems(record)).toEqual([
      { turnId: "b-1", promptSha256: "prompt-b-1", previousReplySha256: null },
      { turnId: "a-1", promptSha256: "prompt-a-1", previousReplySha256: null },
      {
        turnId: "a-3",
        promptSha256: "prompt-a-3",
        previousReplySha256: "reply-a-1",
      },
    ]);
  });
});

describe("toPromptIntentItem", () => {
  test("keeps only the end of the reply a prompt answers", () => {
    const reply = `${"x".repeat(CAPTURE_ANNOTATION_REPLY_CONTEXT_CHARS)}Shall I apply the plan?`;
    const item = toPromptIntentItem({
      ref: {
        turnId: "turn-1",
        promptSha256: "prompt",
        previousReplySha256: "reply",
      },
      bodies: new Map([
        ["prompt", "yes"],
        ["reply", reply],
      ]),
    });

    expect(item.promptText).toBe("yes");
    expect(item.previousReply).toHaveLength(
      CAPTURE_ANNOTATION_REPLY_CONTEXT_CHARS,
    );
    expect(item.previousReply?.endsWith("Shall I apply the plan?")).toBe(true);
  });

  test("throws when a body it names is missing", () => {
    expect(() =>
      toPromptIntentItem({
        ref: {
          turnId: "turn-1",
          promptSha256: "prompt",
          previousReplySha256: "reply",
        },
        bodies: new Map([["prompt", "yes"]]),
      }),
    ).toThrow(CaptureBodyMissingError);
  });
});
