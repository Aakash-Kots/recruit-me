import { describe, expect, test } from "vitest";
import { detectLanguageByExtension } from "@/lib/helpers/workbench/detect-language-by-extension";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("detectLanguageByExtension", () => {
  test("names the language for a known extension", () => {
    expect(detectLanguageByExtension("src/index.ts")).toBe("TypeScript");
    expect(detectLanguageByExtension("app/main.py")).toBe("Python");
    expect(detectLanguageByExtension("crates/core/src/lib.rs")).toBe("Rust");
  });

  test("matches on the basename, not the directories above it", () => {
    expect(detectLanguageByExtension("py/rs/notes.md")).toBe("Markdown");
  });

  test("returns null for an unknown extension", () => {
    expect(detectLanguageByExtension("data/blob.unknownext")).toBeNull();
  });

  test("returns null for a file with no extension", () => {
    expect(detectLanguageByExtension("bin/run")).toBeNull();
  });
});
