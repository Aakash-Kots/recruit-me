import { describe, expect, test } from "bun:test";
import { extractReviewAnswer } from "../extract-review-answer.ts";
import { assistantFixture, textPart, userFixture } from "./session-fixtures.ts";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("extractReviewAnswer", () => {
  test("takes the last fenced JSON block in the reply text", () => {
    const turn = [
      assistantFixture({
        parts: [
          textPart('Draft:\n```json\n{ "level": "first" }\n```\nFinal:\n```json\n{ "level": "last" }\n```'),
        ],
      }),
    ];
    expect(extractReviewAnswer(turn).answer).toEqual({ level: "last" });
  });

  test("takes the last reply's block when several steps wrote one", () => {
    const turn = [
      assistantFixture({ parts: [textPart('```json\n{ "level": "early" }\n```')] }),
      assistantFixture({ parts: [textPart('```json\n{ "level": "late" }\n```')] }),
    ];
    expect(extractReviewAnswer(turn).answer).toEqual({ level: "late" });
  });

  test("reads a reply that is bare JSON", () => {
    const turn = [assistantFixture({ parts: [textPart('  { "level": "bare" }  ')] })];
    expect(extractReviewAnswer(turn).answer).toEqual({ level: "bare" });
  });

  test("ignores the user's own text and unparseable blocks", () => {
    const turn = [
      userFixture('```json\n{ "level": "user" }\n```'),
      assistantFixture({ parts: [textPart("```json\n{ not json }\n```")] }),
    ];
    expect(extractReviewAnswer(turn).answer).toBeUndefined();
  });

  test("reports why the last block failed when none parsed", () => {
    const turn = [
      assistantFixture({ parts: [textPart('```json\n{ "level": [1, 2]] }\n```')] }),
    ];
    const extracted = extractReviewAnswer(turn);
    expect(extracted.answer).toBeUndefined();
    expect(extracted.parseError).toEqual(expect.any(String));
  });

  test("reports no parse error once any block parsed", () => {
    const turn = [
      assistantFixture({
        parts: [textPart('```json\n{ "level": "ok" }\n```\n```json\n{ broken\n```')],
      }),
    ];
    expect(extractReviewAnswer(turn)).toEqual({ answer: { level: "ok" }, parseError: null });
  });

  test("reports no parse error when the reply tried no JSON at all", () => {
    const turn = [assistantFixture({ parts: [textPart("I will read more files first.")] })];
    expect(extractReviewAnswer(turn)).toEqual({ answer: undefined, parseError: null });
  });
});
