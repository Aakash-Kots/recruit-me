import { describe, expect, test } from "vitest";
import { isTestFilePath } from "@/lib/helpers/harness/is-test-file-path";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isTestFilePath", () => {
  test.each([
    "src/__tests__/queue.ts",
    "tests/unit/queue.ts",
    "test/queue.js",
    "packages/api/spec/queue_spec.rb",
    "src/queue.test.ts",
    "src/queue.spec.tsx",
    "app/test_queue.py",
    "app/queue_test.py",
    "pkg/queue/queue_test.go",
  ])("%s holds tests", (path) => {
    expect(isTestFilePath(path)).toBe(true);
  });

  test.each([
    "src/latest.ts",
    "src/contest/entry.ts",
    "src/testing-library.ts",
    "src/queue.ts",
    "docs/spec.md",
  ])("%s does not hold tests", (path) => {
    expect(isTestFilePath(path)).toBe(false);
  });
});
