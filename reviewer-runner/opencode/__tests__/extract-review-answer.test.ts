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
    expect(extractReviewAnswer(turn)).toEqual({ level: "last" });
  });

  test("takes the last reply's block when several steps wrote one", () => {
    const turn = [
      assistantFixture({ parts: [textPart('```json\n{ "level": "early" }\n```')] }),
      assistantFixture({ parts: [textPart('```json\n{ "level": "late" }\n```')] }),
    ];
    expect(extractReviewAnswer(turn)).toEqual({ level: "late" });
  });

  test("reads a reply that is bare JSON", () => {
    const turn = [assistantFixture({ parts: [textPart('  { "level": "bare" }  ')] })];
    expect(extractReviewAnswer(turn)).toEqual({ level: "bare" });
  });

  test("ignores the user's own text and unparseable blocks", () => {
    const turn = [
      userFixture('```json\n{ "level": "user" }\n```'),
      assistantFixture({ parts: [textPart("```json\n{ not json }\n```")] }),
    ];
    expect(extractReviewAnswer(turn)).toBeUndefined();
  });
});
