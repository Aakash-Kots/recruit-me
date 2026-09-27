import { describe, expect, test } from "vitest";
import { AssessmentCountdownStage } from "@/lib/enums/assessments";
import { resolveCountdownStage } from "@/lib/helpers/assessments/resolve-countdown-stage";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DUE_AT = new Date("2026-09-22T15:30:00.000Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveCountdownStage", () => {
  test("is running with more than fifteen minutes left", () => {
    expect(
      resolveCountdownStage({
        dueAt: DUE_AT,
        now: new Date("2026-09-22T15:14:59.999Z"),
      }),
    ).toBe(AssessmentCountdownStage.Running);
  });

  test("warns at exactly fifteen minutes left", () => {
    expect(
      resolveCountdownStage({
        dueAt: DUE_AT,
        now: new Date("2026-09-22T15:15:00.000Z"),
      }),
    ).toBe(AssessmentCountdownStage.Warning);
  });

  test("still warns a millisecond before five minutes left", () => {
    expect(
      resolveCountdownStage({
        dueAt: DUE_AT,
        now: new Date("2026-09-22T15:24:59.999Z"),
      }),
    ).toBe(AssessmentCountdownStage.Warning);
  });

  test("is urgent at exactly five minutes left", () => {
    expect(
      resolveCountdownStage({
        dueAt: DUE_AT,
        now: new Date("2026-09-22T15:25:00.000Z"),
      }),
    ).toBe(AssessmentCountdownStage.Urgent);
  });

  test("is urgent a millisecond before time-up", () => {
    expect(
      resolveCountdownStage({
        dueAt: DUE_AT,
        now: new Date("2026-09-22T15:29:59.999Z"),
      }),
    ).toBe(AssessmentCountdownStage.Urgent);
  });

  test("is time-up exactly at the deadline and after", () => {
    expect(resolveCountdownStage({ dueAt: DUE_AT, now: DUE_AT })).toBe(
      AssessmentCountdownStage.TimeUp,
    );
    expect(
      resolveCountdownStage({
        dueAt: DUE_AT,
        now: new Date("2026-09-22T15:31:00.000Z"),
      }),
    ).toBe(AssessmentCountdownStage.TimeUp);
  });
});
