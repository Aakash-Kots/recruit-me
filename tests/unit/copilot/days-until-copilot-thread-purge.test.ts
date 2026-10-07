import { describe, expect, test } from "vitest";
import { COPILOT_DELETED_THREAD_RETENTION_DAYS } from "@/lib/constants/copilot";
import { daysUntilCopilotThreadPurge } from "@/lib/helpers/copilot/days-until-copilot-thread-purge";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW = new Date("2026-10-06T12:00:00.000Z");
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("daysUntilCopilotThreadPurge", () => {
  test("a thread deleted moments ago has the full retention left", () => {
    expect(
      daysUntilCopilotThreadPurge({
        deletedAt: new Date(NOW.getTime() - HOUR_MS),
        now: NOW,
      }),
    ).toBe(COPILOT_DELETED_THREAD_RETENTION_DAYS);
  });

  test("each whole day elapsed takes a day off", () => {
    expect(
      daysUntilCopilotThreadPurge({
        deletedAt: new Date(NOW.getTime() - 3 * DAY_MS - HOUR_MS),
        now: NOW,
      }),
    ).toBe(COPILOT_DELETED_THREAD_RETENTION_DAYS - 3);
  });

  test("a thread past retention reads 0, never negative", () => {
    expect(
      daysUntilCopilotThreadPurge({
        deletedAt: new Date(
          NOW.getTime() - (COPILOT_DELETED_THREAD_RETENTION_DAYS + 5) * DAY_MS,
        ),
        now: NOW,
      }),
    ).toBe(0);
  });
});
