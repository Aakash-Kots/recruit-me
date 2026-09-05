import { describe, expect, test } from "vitest";
import { rankLanguagesByFrequency } from "@/lib/helpers/search/rank-languages-by-frequency";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("rankLanguagesByFrequency", () => {
  test("counts a language across every list it appears in", () => {
    expect(
      rankLanguagesByFrequency({
        languageLists: [
          ["Go", "TypeScript"],
          ["Go"],
          ["Go", "Rust"],
        ],
        limit: 3,
      }),
    ).toEqual(["Go", "Rust", "TypeScript"]);
  });

  test("breaks ties on the name so two identical runs agree", () => {
    expect(
      rankLanguagesByFrequency({
        languageLists: [["Zig", "Elixir"]],
        limit: 2,
      }),
    ).toEqual(["Elixir", "Zig"]);
  });

  test("caps the result at the limit", () => {
    expect(
      rankLanguagesByFrequency({
        languageLists: [["Go", "Rust", "Zig"]],
        limit: 2,
      }),
    ).toEqual(["Go", "Rust"]);
  });

  test("returns nothing when there are no languages", () => {
    expect(rankLanguagesByFrequency({ languageLists: [[]], limit: 3 })).toEqual(
      [],
    );
  });
});
