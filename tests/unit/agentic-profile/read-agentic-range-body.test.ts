import { gzipSync } from "node:zlib";
import { Hono } from "hono";
import { describe, expect, test } from "vitest";
import {
  AGENTIC_CONDENSED_FORMAT_VERSION,
  AGENTIC_RANGE_BODY_LIMIT_BYTES,
} from "@/lib/constants/agentic-profile";
import {
  AgenticCaptureSessionSource,
  AgenticCondensedRecordKind,
} from "@/lib/enums/agentic-profile";
import type { AgenticRangeUpload } from "@/lib/schemas";
import { readAgenticRangeBody } from "../../../server/lib/helpers/agentic-profile/read-agentic-range-body";
import { toAgenticCaptureErrorResponse } from "../../../server/lib/helpers/api/to-agentic-capture-error-response";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RANGE: AgenticRangeUpload = {
  projectKey: "github.com/owner/repo",
  claudeSessionId: "sess-1",
  agentId: "",
  source: AgenticCaptureSessionSource.Backfill,
  fromOffset: 0,
  consumedBytes: 120,
  formatVersion: AGENTIC_CONDENSED_FORMAT_VERSION,
  records: [],
};

// The range route without auth or storage: read the body, answer with it or its error.
const app = new Hono().post("/", async (c) => {
  try {
    return c.json({ data: await readAgenticRangeBody(c) }, 200);
  } catch (error) {
    return toAgenticCaptureErrorResponse(c, error);
  }
});

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function postGzipped(body: Uint8Array<ArrayBuffer>): Promise<Response> {
  return app.request("/", {
    method: "POST",
    headers: { "Content-Encoding": "gzip", "Content-Type": "application/json" },
    body,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readAgenticRangeBody", () => {
  test("a gzipped range inflates and validates", async () => {
    const response = await postGzipped(gzipSync(JSON.stringify(RANGE)));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: RANGE });
  });

  test("a plain JSON range is read as is", async () => {
    const response = await app.request("/", {
      method: "POST",
      body: JSON.stringify(RANGE),
    });

    expect(response.status).toBe(200);
  });

  test("a body inflating past the limit is 413 however small it is compressed", async () => {
    const inflated = JSON.stringify({
      ...RANGE,
      padding: " ".repeat(AGENTIC_RANGE_BODY_LIMIT_BYTES),
    });
    const compressed = gzipSync(inflated);
    expect(compressed.byteLength).toBeLessThan(AGENTIC_RANGE_BODY_LIMIT_BYTES / 100);

    const response = await postGzipped(compressed);

    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ error: { code: "RANGE_TOO_LARGE" } });
  });

  test.each([
    ["not gzip", new TextEncoder().encode(JSON.stringify(RANGE))],
    ["not JSON", gzipSync("{not json")],
    ["an unknown format version", gzipSync(JSON.stringify({ ...RANGE, formatVersion: 99 }))],
    [
      "a record smuggling tool output",
      gzipSync(
        JSON.stringify({
          ...RANGE,
          records: [
            {
              v: AGENTIC_CONDENSED_FORMAT_VERSION,
              ts: null,
              uuid: null,
              parentUuid: null,
              kind: AgenticCondensedRecordKind.Thinking,
              chars: 3,
              output: "secret",
            },
          ],
        }),
      ),
    ],
  ])("a body that is %s is 400", async (_label, body) => {
    const response = await postGzipped(body);

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "INVALID_RANGE" } });
  });
});
