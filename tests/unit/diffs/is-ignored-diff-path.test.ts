import { describe, expect, test } from "vitest";
import { isIgnoredDiffPath } from "@/lib/helpers/diffs/is-ignored-diff-path";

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

  test("drops build output and virtualenv directories across ecosystems", () => {
    expect(isIgnoredDiffPath("out/index.html")).toBe(true);
    expect(isIgnoredDiffPath("target/debug/app")).toBe(true);
    expect(isIgnoredDiffPath("apps/web/.turbo/turbo-build.log")).toBe(true);
    expect(isIgnoredDiffPath(".venv/lib/site.py")).toBe(true);
    expect(isIgnoredDiffPath("pkg/__pycache__/mod.cpython-312.pyc")).toBe(true);
  });

  test("drops the lockfiles of Go, Python and npm shrinkwrap", () => {
    expect(isIgnoredDiffPath("go.sum")).toBe(true);
    expect(isIgnoredDiffPath("uv.lock")).toBe(true);
    expect(isIgnoredDiffPath("Pipfile.lock")).toBe(true);
    expect(isIgnoredDiffPath("npm-shrinkwrap.json")).toBe(true);
  });

  test("drops minified bundles and source maps but keeps their sources", () => {
    expect(isIgnoredDiffPath("public/vendor.min.js")).toBe(true);
    expect(isIgnoredDiffPath("public/site.MIN.CSS")).toBe(true);
    expect(isIgnoredDiffPath("public/app.js.map")).toBe(true);
    expect(isIgnoredDiffPath("src/min.ts")).toBe(false);
    expect(isIgnoredDiffPath("src/map.ts")).toBe(false);
    expect(isIgnoredDiffPath("go.mod")).toBe(false);
  });
});
