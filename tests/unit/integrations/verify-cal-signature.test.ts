import { createHmac } from "node:crypto";
import { describe, expect, test } from "vitest";
import { CAL_WEBHOOK_SIGNATURE_PREFIX } from "../../../server/lib/constants/cal-webhooks";
import { verifyWebhookSignature } from "../../../server/lib/helpers/webhooks/verify-signature";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SECRET = "cal-signing-secret";
const RAW_BODY = '{"triggerEvent":"BOOKING_CREATED","payload":{"uid":"bk_1"}}';

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** What Cal.com puts in x-cal-signature-256: a bare hex digest, no prefix. */
function sign(body: string, secret: string): string {
  return createHmac("sha256", secret).update(body, "utf8").digest("hex");
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("verifyWebhookSignature with Cal.com's empty prefix", () => {
  test("a bare hex digest verifies", () => {
    expect(
      verifyWebhookSignature({
        rawBody: RAW_BODY,
        secret: SECRET,
        signature: sign(RAW_BODY, SECRET),
        prefix: CAL_WEBHOOK_SIGNATURE_PREFIX,
      }),
    ).toBe(true);
  });

  test("a digest carrying GitHub's prefix does not", () => {
    expect(
      verifyWebhookSignature({
        rawBody: RAW_BODY,
        secret: SECRET,
        signature: `sha256=${sign(RAW_BODY, SECRET)}`,
        prefix: CAL_WEBHOOK_SIGNATURE_PREFIX,
      }),
    ).toBe(false);
  });

  test("another workspace's secret does not", () => {
    expect(
      verifyWebhookSignature({
        rawBody: RAW_BODY,
        secret: SECRET,
        signature: sign(RAW_BODY, "another-workspace-secret"),
        prefix: CAL_WEBHOOK_SIGNATURE_PREFIX,
      }),
    ).toBe(false);
  });
});
