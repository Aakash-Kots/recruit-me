import { describe, expect, test } from "vitest";
import { TelemetrySendOutcomeKind } from "@/lib/enums/workbench";
import { classifyTelemetryResponse } from "@/lib/helpers/workbench/classify-telemetry-response";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("classifyTelemetryResponse", () => {
  test.each([200, 204])("%i is accepted", (status) => {
    expect(classifyTelemetryResponse({ status, retryAfter: null })).toEqual({
      kind: TelemetrySendOutcomeKind.Accepted,
    });
  });

  test("401 stops the queue for good", () => {
    expect(classifyTelemetryResponse({ status: 401, retryAfter: null })).toEqual(
      { kind: TelemetrySendOutcomeKind.Stop },
    );
  });

  test.each([400, 404, 413])("%i drops the batch", (status) => {
    expect(classifyTelemetryResponse({ status, retryAfter: null })).toEqual({
      kind: TelemetrySendOutcomeKind.Drop,
    });
  });

  test("429 retries after the seconds the edge asked for", () => {
    expect(classifyTelemetryResponse({ status: 429, retryAfter: "7" })).toEqual({
      kind: TelemetrySendOutcomeKind.Retry,
      retryAfterMs: 7_000,
    });
  });

  test.each([500, 502, 503])("%i retries on the queue's own backoff", (status) => {
    expect(classifyTelemetryResponse({ status, retryAfter: null })).toEqual({
      kind: TelemetrySendOutcomeKind.Retry,
      retryAfterMs: null,
    });
  });

  test.each(["", "soon", "-3", "Wed, 21 Oct 2026 07:28:00 GMT"])(
    "an unreadable Retry-After of %j falls back to the backoff",
    (retryAfter) => {
      expect(classifyTelemetryResponse({ status: 429, retryAfter })).toEqual({
        kind: TelemetrySendOutcomeKind.Retry,
        retryAfterMs: null,
      });
    },
  );
});
