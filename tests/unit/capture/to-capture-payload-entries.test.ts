import { describe, expect, test } from "vitest";
import { TelemetrySurface } from "@/lib/enums/workbench";
import { toCapturePayloadEntries } from "@/lib/helpers/capture/to-capture-payload-entries";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SHA_A = "a".repeat(40);
const SHA_B = "b".repeat(40);
const SHA_C = "c".repeat(40);
const SHA_D = "d".repeat(40);

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCapturePayloadEntries", () => {
  test("prints booleans, nulls and enums literally, in payload order", () => {
    expect(
      toCapturePayloadEntries({
        visible: true,
        focused: false,
        activeSurface: TelemetrySurface.Terminal,
      }),
    ).toEqual([
      { key: "visible", value: "true" },
      { key: "focused", value: "false" },
      { key: "activeSurface", value: "terminal" },
    ]);
    expect(toCapturePayloadEntries({ pausedMs: null })).toEqual([
      { key: "pausedMs", value: "null" },
    ]);
  });

  test("reads duration fields as durations and counts as plain numbers", () => {
    expect(
      toCapturePayloadEntries({ viewportWidth: 1440, viewportHeight: 900 }),
    ).toEqual([
      { key: "viewportWidth", value: "1440" },
      { key: "viewportHeight", value: "900" },
    ]);
    expect(toCapturePayloadEntries({ idleMs: 192_000 })).toEqual([
      { key: "idleMs", value: "3m 12s" },
    ]);
  });

  test("shortens shas and previews long sha lists", () => {
    expect(
      toCapturePayloadEntries({
        branch: "main",
        headSha: SHA_A,
        previousRemoteSha: null,
        pushedShas: [SHA_A, SHA_B, SHA_C, SHA_D],
        shasTruncated: false,
      }),
    ).toEqual([
      { key: "branch", value: "main" },
      { key: "headSha", value: "aaaaaaa" },
      { key: "previousRemoteSha", value: "null" },
      { key: "pushedShas", value: "4 · aaaaaaa, bbbbbbb, ccccccc, …" },
      { key: "shasTruncated", value: "false" },
    ]);
  });
});
