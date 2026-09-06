import { describe, expect, test } from "vitest";
import { calWebhookSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

// Cal.com's docs type `id` as a number and the live v2 API returns a UUID
// string, so the schema has to hold the line the docs get wrong.
describe("calWebhookSchema", () => {
  test("parses the UUID string id the live API returns", () => {
    const parsed = calWebhookSchema.safeParse({
      id: "c7bccc53-93b8-45a8-b441-922efb4a2ec4",
      subscriberUrl: "https://api.recruit.me/api/webhooks/cal/abc123",
      triggers: ["BOOKING_CREATED"],
      active: true,
      version: "2021-10-20",
    });

    expect(parsed.success).toBe(true);
  });

  test("rejects a numeric id rather than coercing it to a string", () => {
    const parsed = calWebhookSchema.safeParse({
      id: 42,
      subscriberUrl: "https://api.recruit.me/api/webhooks/cal/abc123",
      triggers: ["BOOKING_CREATED"],
      active: true,
    });

    expect(parsed.success).toBe(false);
  });

  test("keeps the read-only fields a create response omits optional", () => {
    const parsed = calWebhookSchema.safeParse({
      id: "c7bccc53-93b8-45a8-b441-922efb4a2ec4",
      subscriberUrl: "https://api.recruit.me/api/webhooks/cal/abc123",
      triggers: ["BOOKING_CREATED"],
      active: false,
      version: "2021-10-20",
      teamId: null,
      eventTypeId: null,
      createdAt: "2026-09-06T08:53:07.343Z",
    });

    expect(parsed.success).toBe(true);
  });
})
