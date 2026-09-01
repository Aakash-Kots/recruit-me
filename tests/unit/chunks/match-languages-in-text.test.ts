import { describe, expect, test } from "vitest";
import { matchLanguagesInText } from "@/lib/helpers/chunks/match-languages-in-text";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("matchLanguagesInText", () => {
  test("a skill named in the prose is matched", () => {
    expect(
      matchLanguagesInText("Built the settlement service in Go.", [
        "go",
        "rust",
      ]),
    ).toEqual(["go"]);
  });

  test("a skill the prose never names is not matched", () => {
    expect(matchLanguagesInText("Built the settlement service.", ["go"])).toEqual(
      [],
    );
  });

  // The reason matching is whole-token: "go" is a substring of a great many
  // ordinary English words, and substring matching would tag nearly every role.
  test("a skill appearing only inside a longer word is not matched", () => {
    expect(matchLanguagesInText("Going to production weekly.", ["go"])).toEqual(
      [],
    );
  });

  test("punctuated language names survive tokenization", () => {
    expect(
      matchLanguagesInText("Wrote C++ and C# services on Node.js.", [
        "cpp",
        "csharp",
        "nodejs",
      ]),
    ).toEqual(["cpp", "csharp", "nodejs"]);
  });

  test("aliases in the prose resolve to the stored skill name", () => {
    expect(
      matchLanguagesInText("Deployed on k8s with Postgres.", [
        "kubernetes",
        "postgresql",
      ]),
    ).toEqual(["kubernetes", "postgresql"]);
  });

  test("a skill named repeatedly is returned once", () => {
    expect(matchLanguagesInText("Go, more Go, always Go.", ["go"])).toEqual([
      "go",
    ]);
  });

  // A recorded limitation, not a bug: normalizeSkillName collapses whitespace out
  // of a skill, so a multi-word skill can never equal a single prose token.
  test("multi-word skills are not matched", () => {
    expect(
      matchLanguagesInText("Focused on machine learning.", ["machinelearning"]),
    ).toEqual([]);
  });
});
