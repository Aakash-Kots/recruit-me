import { describe, expect, test } from "vitest";
import { toInitials } from "@/lib/helpers/common/to-initials";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toInitials", () => {
  test.each([
    ["ada", "A"],
    ["Ada Lovelace", "AL"],
    ["Ada King Countess of Lovelace", "AL"],
    ["  grace   hopper  ", "GH"],
  ])("%s reads as %s", (name, expected) => {
    expect(toInitials(name)).toBe(expected);
  });

  test.each([[""], ["   "], ["\t\n"]])("a blank name %j has no initials", (name) => {
    expect(toInitials(name)).toBe("");
  });

  test.each([
    ["Łukasz Żak", "ŁŻ"],
    ["山田 太郎", "山太"],
    ["Ольга Петрова", "ОП"],
    ["😀 Smile", "😀S"],
  ])("non-Latin %s reads as %s", (name, expected) => {
    expect(toInitials(name)).toBe(expected);
  });
});
