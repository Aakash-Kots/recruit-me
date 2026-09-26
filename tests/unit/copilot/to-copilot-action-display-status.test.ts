import { describe, expect, test } from "vitest";
import {
  CopilotActionDisplayStatus,
  CopilotActionStatus,
} from "@/lib/enums/copilot";
import { toCopilotActionDisplayStatus } from "@/lib/helpers/copilot/to-copilot-action-display-status";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EXPIRES_AT = new Date("2026-09-27T12:00:00.000Z");
const BEFORE_EXPIRY = new Date("2026-09-27T11:59:59.000Z");
const AFTER_EXPIRY = new Date("2026-09-27T12:00:01.000Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCopilotActionDisplayStatus", () => {
  test("a pending action before its deadline is pending", () => {
    expect(
      toCopilotActionDisplayStatus({
        status: CopilotActionStatus.Pending,
        expiresAt: EXPIRES_AT,
        now: BEFORE_EXPIRY,
      }),
    ).toBe(CopilotActionDisplayStatus.Pending);
  });

  test("a pending action expires at its deadline, not a moment after", () => {
    expect(
      toCopilotActionDisplayStatus({
        status: CopilotActionStatus.Pending,
        expiresAt: EXPIRES_AT,
        now: EXPIRES_AT,
      }),
    ).toBe(CopilotActionDisplayStatus.Expired);
  });

  test("a decided action keeps its stored status past the deadline", () => {
    const decided = [
      [CopilotActionStatus.Confirmed, CopilotActionDisplayStatus.Confirmed],
      [CopilotActionStatus.Dismissed, CopilotActionDisplayStatus.Dismissed],
      [CopilotActionStatus.Failed, CopilotActionDisplayStatus.Failed],
    ] as const;
    for (const [status, displayed] of decided) {
      expect(
        toCopilotActionDisplayStatus({
          status,
          expiresAt: EXPIRES_AT,
          now: AFTER_EXPIRY,
        }),
      ).toBe(displayed);
    }
  });
});
