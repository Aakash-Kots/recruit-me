import { describe, expect, test } from "vitest";
import { toPreviewOrigin } from "@/lib/helpers/workbench/to-preview-origin";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TEMPLATE = "https://{port}-sandbox123.e2b.app";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toPreviewOrigin", () => {
  test("the raw port is linked when no proxy port was allocated", () => {
    expect(
      toPreviewOrigin({ template: TEMPLATE, port: 3000, previewPort: null }),
    ).toBe("https://3000-sandbox123.e2b.app");
  });

  // The proxy is what E2B must forward for the dev server to see a localhost
  // Host, so its port wins over the raw one.
  test("the proxy port is linked when one was allocated", () => {
    expect(
      toPreviewOrigin({ template: TEMPLATE, port: 3000, previewPort: 44_321 }),
    ).toBe("https://44321-sandbox123.e2b.app");
  });

  // Only the placeholder is touched: a port that happens to appear elsewhere in
  // the host must not be rewritten.
  test("a different port yields a different origin", () => {
    expect(
      toPreviewOrigin({ template: TEMPLATE, port: 5173, previewPort: null }),
    ).toBe("https://5173-sandbox123.e2b.app");
  });
});
