import { describe, expect, test } from "vitest";
import { PLAIN_TEXT_LANGUAGE } from "@/lib/constants/code-highlighting";
import {
  resolveLanguageFromFence,
  resolveLanguageFromPath,
} from "@/lib/helpers/code-highlighting/resolve-code-language";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveLanguageFromPath", () => {
  test("reads the extension as a Shiki alias", () => {
    expect(resolveLanguageFromPath("lib/calculator.ts")).toBe("ts");
    expect(resolveLanguageFromPath("app/ui/calculator.tsx")).toBe("tsx");
    expect(resolveLanguageFromPath("scripts/seed.PY")).toBe("py");
  });

  test("maps extensions Shiki has no alias for", () => {
    expect(resolveLanguageFromPath("include/vector.hpp")).toBe("cpp");
    expect(resolveLanguageFromPath("lib/app.ex")).toBe("elixir");
  });

  test("reads extensionless files by basename", () => {
    expect(resolveLanguageFromPath("docker/Dockerfile")).toBe("dockerfile");
    expect(resolveLanguageFromPath("Makefile")).toBe("makefile");
    expect(resolveLanguageFromPath(".env")).toBe("dotenv");
  });

  test("falls back to plain text", () => {
    expect(resolveLanguageFromPath("notes.xyz")).toBe(PLAIN_TEXT_LANGUAGE);
    expect(resolveLanguageFromPath("LICENSE")).toBe(PLAIN_TEXT_LANGUAGE);
    expect(resolveLanguageFromPath(".gitignore")).toBe(PLAIN_TEXT_LANGUAGE);
  });
});

describe("resolveLanguageFromFence", () => {
  test("accepts ids and aliases in any case", () => {
    expect(resolveLanguageFromFence("python")).toBe("python");
    expect(resolveLanguageFromFence("TS")).toBe("ts");
  });

  test("falls back to plain text for an empty or unknown fence", () => {
    expect(resolveLanguageFromFence("")).toBe(PLAIN_TEXT_LANGUAGE);
    expect(resolveLanguageFromFence("pseudo")).toBe(PLAIN_TEXT_LANGUAGE);
  });
});
