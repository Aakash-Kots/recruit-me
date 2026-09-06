import { describe, expect, test } from "vitest";
import { githubWebhookEnvelopeSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

// The envelope exists to be incapable of rejecting: a delivery lost to a strict
// schema is a delivery nobody can replay.
describe("githubWebhookEnvelopeSchema", () => {
  test("an installation payload yields its action and installation id", () => {
    const parsed = githubWebhookEnvelopeSchema.parse({
      action: "created",
      installation: { id: 42, account: { login: "acme" } },
      sender: { login: "someone" },
    });

    expect(parsed.action).toBe("created");
    expect(parsed.installation?.id).toBe(42);
    expect(parsed.repository).toBeUndefined();
  });

  test("a push payload with no action still parses", () => {
    const parsed = githubWebhookEnvelopeSchema.parse({
      ref: "refs/heads/main",
      repository: { id: 7, full_name: "acme/widgets" },
      installation: { id: 42 },
    });

    expect(parsed.action).toBeUndefined();
    expect(parsed.repository?.id).toBe(7);
  });

  test("a payload with no installation at all parses", () => {
    expect(githubWebhookEnvelopeSchema.parse({ zen: "Design for failure." })).
      toEqual({ zen: "Design for failure." });
  });

  test("fields GitHub adds later survive the parse rather than being stripped", () => {
    const parsed = githubWebhookEnvelopeSchema.parse({
      action: "created",
      something_new: { nested: true },
    });

    expect(Reflect.get(parsed, "something_new")).toEqual({ nested: true });
  });

  test("an empty object parses, so an unknown event is still logged", () => {
    expect(githubWebhookEnvelopeSchema.safeParse({}).success).toBe(true);
  });
});
