import { describe, expect, test } from "vitest";
import { buildCalWebhookUrl } from "@/lib/helpers/integrations/build-cal-webhook-url";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCalWebhookUrl", () => {
  test("puts the endpoint token on the ingress path", () => {
    expect(
      buildCalWebhookUrl({
        apiBaseUrl: "https://api.recruit.me",
        endpointToken: "abc123",
      }),
    ).toBe("https://api.recruit.me/api/webhooks/cal/abc123");
  });

  test("ignores a path already on the API base, which is an origin not a prefix", () => {
    expect(
      buildCalWebhookUrl({
        apiBaseUrl: "http://localhost:4000/",
        endpointToken: "abc123",
      }),
    ).toBe("http://localhost:4000/api/webhooks/cal/abc123");
  });
});
