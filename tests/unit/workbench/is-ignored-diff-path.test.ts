import { describe, expect, test } from "vitest";
import { isIgnoredDiffPath } from "@/lib/helpers/workbench/is-ignored-diff-path";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isIgnoredDiffPath", () => {
  test("keeps ordinary source files", () => {
    expect(isIgnoredDiffPath("src/index.ts")).toBe(false);
    expect(isIgnoredDiffPath("app/components/button.tsx")).toBe(false);
  });

  test("drops vendored and generated directories at any depth", () => {
    expect(isIgnoredDiffPath("node_modules/left-pad/index.js")).toBe(true);
    expect(isIgnoredDiffPath("packages/web/dist/bundle.js")).toBe(true);
    expect(isIgnoredDiffPath(".next/server/page.js")).toBe(true);
  });

  test("drops lockfiles by basename", () => {
    expect(isIgnoredDiffPath("bun.lock")).toBe(true);
    expect(isIgnoredDiffPath("apps/api/package-lock.json")).toBe(true);
  });

  test("drops files with a binary extension", () => {
    expect(isIgnoredDiffPath("public/logo.png")).toBe(true);
    expect(isIgnoredDiffPath("assets/font.WOFF2")).toBe(true);
  });

  test("does not mistake a directory fragment for a substring", () => {
    expect(isIgnoredDiffPath("redistribute/config.ts")).toBe(false);
  });
});
