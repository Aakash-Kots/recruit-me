import { describe, expect, test } from "vitest";
import { collectActiveWebhookSecrets } from "@/lib/helpers/integrations/collect-active-webhook-secrets";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW = new Date("2026-09-06T12:00:00.000Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("collectActiveWebhookSecrets", () => {
  test("carries only the current secret when nothing was rotated", () => {
    expect(
      collectActiveWebhookSecrets({
        currentSecret: "new",
        previousSecret: null,
        previousSecretExpiresAt: null,
        now: NOW,
      }),
    ).toEqual(["new"]);
  });

  test("carries both while the window is open", () => {
    expect(
      collectActiveWebhookSecrets({
        currentSecret: "new",
        previousSecret: "old",
        previousSecretExpiresAt: new Date("2026-09-06T12:00:01.000Z"),
        now: NOW,
      }),
    ).toEqual(["new", "old"]);
  });

  test("drops the previous secret once the window closes", () => {
    expect(
      collectActiveWebhookSecrets({
        currentSecret: "new",
        previousSecret: "old",
        previousSecretExpiresAt: new Date("2026-09-06T11:59:59.000Z"),
        now: NOW,
      }),
    ).toEqual(["new"]);
  });

  test("treats the expiry instant itself as closed", () => {
    expect(
      collectActiveWebhookSecrets({
        currentSecret: "new",
        previousSecret: "old",
        previousSecretExpiresAt: NOW,
        now: NOW,
      }),
    ).toEqual(["new"]);
  });

  test("ignores a previous secret left without an expiry", () => {
    expect(
      collectActiveWebhookSecrets({
        currentSecret: "new",
        previousSecret: "old",
        previousSecretExpiresAt: null,
        now: NOW,
      }),
    ).toEqual(["new"]);
  });
});
