import { describe, expect, test } from "vitest";
import { buildCalDeliveryId } from "../../../server/lib/helpers/cal-webhooks/build-delivery-id";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RAW_BODY = '{"triggerEvent":"BOOKING_CREATED","payload":{"uid":"bk_1"}}';
const ENDPOINT_TOKEN = "0123456789abcdef0123456789abcdef";
const OTHER_ENDPOINT_TOKEN = "fedcba9876543210fedcba9876543210";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCalDeliveryId", () => {
  test("a retry of the same delivery hashes the same", () => {
    expect(
      buildCalDeliveryId({ endpointToken: ENDPOINT_TOKEN, rawBody: RAW_BODY }),
    ).toBe(
      buildCalDeliveryId({ endpointToken: ENDPOINT_TOKEN, rawBody: RAW_BODY }),
    );
  });

  // The reason the token is hashed in at all: one Cal.com account can serve two
  // workspaces, and identical bytes must not dedupe the second one away.
  test("the same body to two workspaces hashes differently", () => {
    expect(
      buildCalDeliveryId({ endpointToken: ENDPOINT_TOKEN, rawBody: RAW_BODY }),
    ).not.toBe(
      buildCalDeliveryId({
        endpointToken: OTHER_ENDPOINT_TOKEN,
        rawBody: RAW_BODY,
      }),
    );
  });

  test("a changed body hashes differently", () => {
    expect(
      buildCalDeliveryId({ endpointToken: ENDPOINT_TOKEN, rawBody: RAW_BODY }),
    ).not.toBe(
      buildCalDeliveryId({
        endpointToken: ENDPOINT_TOKEN,
        rawBody: RAW_BODY.replace("bk_1", "bk_2"),
      }),
    );
  });

  // The separator is what stops a token's tail and a body's head sliding into
  // each other and colliding across two different workspaces.
  test("the token and the body cannot be shifted into each other", () => {
    expect(
      buildCalDeliveryId({ endpointToken: "ab", rawBody: "cd" }),
    ).not.toBe(buildCalDeliveryId({ endpointToken: "a", rawBody: "bcd" }));
  });
});
