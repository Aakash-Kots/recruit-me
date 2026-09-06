import { createHmac } from "node:crypto";
import { describe, expect, test } from "vitest";
import { verifyWebhookSignature } from "../../../server/lib/helpers/webhooks/verify-signature";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SECRET = "webhook-secret";
// Deliberately not the shape JSON.stringify produces: GitHub's bodies carry
// their own spacing, which is what makes re-serializing them a real hazard.
const RAW_BODY = '{"action": "created", "installation": {"id": 42}}';
const PREFIX = "sha256=";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function sign(body: string, secret: string): string {
  return `${PREFIX}${createHmac("sha256", secret).update(body, "utf8").digest("hex")}`;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("verifyWebhookSignature", () => {
  test("a body signed with the right secret verifies", () => {
    expect(
      verifyWebhookSignature({
        rawBody: RAW_BODY,
        secret: SECRET,
        signature: sign(RAW_BODY, SECRET),
        prefix: PREFIX,
      }),
    ).toBe(true);
  });

  test("a body signed with another secret does not", () => {
    expect(
      verifyWebhookSignature({
        rawBody: RAW_BODY,
        secret: SECRET,
        signature: sign(RAW_BODY, "someone-elses-secret"),
        prefix: PREFIX,
      }),
    ).toBe(false);
  });

  test("re-serializing the body breaks the signature", () => {
    const signature = sign(RAW_BODY, SECRET);

    expect(
      verifyWebhookSignature({
        rawBody: JSON.stringify(JSON.parse(RAW_BODY)),
        secret: SECRET,
        signature,
        prefix: PREFIX,
      }),
    ).toBe(false);
  });

  // timingSafeEqual throws on a length mismatch, which would surface as a 500
  // and make GitHub redeliver a request that can never pass.
  test("a truncated digest returns false instead of throwing", () => {
    expect(
      verifyWebhookSignature({
        rawBody: RAW_BODY,
        secret: SECRET,
        signature: `${PREFIX}deadbeef`,
        prefix: PREFIX,
      }),
    ).toBe(false);
  });

  test("a missing header returns false", () => {
    expect(
      verifyWebhookSignature({
        rawBody: RAW_BODY,
        secret: SECRET,
        signature: null,
        prefix: PREFIX,
      }),
    ).toBe(false);
  });

  test("a bare digest without the prefix returns false", () => {
    const signature = sign(RAW_BODY, SECRET).slice(PREFIX.length);

    expect(
      verifyWebhookSignature({
        rawBody: RAW_BODY,
        secret: SECRET,
        signature,
        prefix: PREFIX,
      }),
    ).toBe(false);
  });
});
