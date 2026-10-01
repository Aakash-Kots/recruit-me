import { describe, expect, test } from "vitest";
import { resolveSimulationAutoAnswerAt } from "@/lib/helpers/simulations/resolve-simulation-auto-answer-at";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DUE_AT = new Date("2026-10-01T10:20:00.000Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveSimulationAutoAnswerAt", () => {
  test("leaves the whole call cap plus a minute's buffer before the deadline", () => {
    expect(
      resolveSimulationAutoAnswerAt({
        dueAt: DUE_AT,
        maxCallMinutes: 8,
      }).toISOString(),
    ).toBe("2026-10-01T10:11:00.000Z");
  });

  test("answers earlier for a longer call", () => {
    expect(
      resolveSimulationAutoAnswerAt({
        dueAt: DUE_AT,
        maxCallMinutes: 15,
      }).toISOString(),
    ).toBe("2026-10-01T10:04:00.000Z");
  });
});
