import { describe, expect, test } from "vitest";
import { resolveWebhookProvisioning } from "@/lib/helpers/integrations/resolve-webhook-provisioning";
import type { CalWebhook } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const OUR_URL = "https://api.recruit.me/api/webhooks/cal/abc123";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildWebhook(overrides: Partial<CalWebhook> = {}): CalWebhook {
  return {
    id: "9aff2df2-d5c8-4f00-bee4-f562dbb61343",
    subscriberUrl: OUR_URL,
    triggers: ["BOOKING_CREATED"],
    active: true,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveWebhookProvisioning", () => {
  test("creates when the account has no webhooks", () => {
    expect(
      resolveWebhookProvisioning({ existing: [], subscriberUrl: OUR_URL }),
    ).toBeNull();
  });

  test("creates when only a foreign subscriber URL is present", () => {
    expect(
      resolveWebhookProvisioning({
        existing: [buildWebhook({ subscriberUrl: "https://smee.io/abc" })],
        subscriberUrl: OUR_URL,
      }),
    ).toBeNull();
  });

  test("adopts the webhook already pointing at us", () => {
    expect(
      resolveWebhookProvisioning({
        existing: [buildWebhook({ id: "adopt-me" })],
        subscriberUrl: OUR_URL,
      }),
    ).toBe("adopt-me");
  });

  test("prefers the active duplicate, because that is the one delivering", () => {
    expect(
      resolveWebhookProvisioning({
        existing: [
          buildWebhook({ id: "dormant", active: false }),
          buildWebhook({ id: "delivering", active: true }),
        ],
        subscriberUrl: OUR_URL,
      }),
    ).toBe("delivering");
  });

  test("adopts an inactive webhook rather than leaving an orphan behind", () => {
    expect(
      resolveWebhookProvisioning({
        existing: [buildWebhook({ id: "dormant", active: false })],
        subscriberUrl: OUR_URL,
      }),
    ).toBe("dormant");
  });
});
