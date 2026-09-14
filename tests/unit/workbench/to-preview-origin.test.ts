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
  test("the port replaces the template's placeholder", () => {
    expect(toPreviewOrigin({ template: TEMPLATE, port: 3000 })).toBe(
      "https://3000-sandbox123.e2b.app",
    );
  });

  // Only the placeholder is touched: a port that happens to appear elsewhere in
  // the host must not be rewritten.
  test("a different port yields a different origin", () => {
    expect(toPreviewOrigin({ template: TEMPLATE, port: 5173 })).toBe(
      "https://5173-sandbox123.e2b.app",
    );
  });
});
