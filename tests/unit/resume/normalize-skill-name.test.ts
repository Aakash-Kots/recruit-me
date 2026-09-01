import { describe, expect, test } from "vitest";
import { normalizeSkillName } from "@/lib/helpers/resume/normalize-skill-name";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("normalizeSkillName", () => {
  test("casing and surrounding whitespace do not create distinct skills", () => {
    expect(normalizeSkillName("  TypeScript ")).toBe(
      normalizeSkillName("typescript"),
    );
  });

  test("Golang collapses onto the spelling GitHub reports languages under", () => {
    expect(normalizeSkillName("Golang")).toBe("go");
    expect(normalizeSkillName("Go")).toBe("go");
  });

  // Stripping punctuation before consulting the alias map would fold all three
  // of these onto "c", merging three unrelated languages into one subject.
  test("C, C++, and C# stay three separate skills", () => {
    const normalized = ["C", "C++", "C#"].map(normalizeSkillName);
    expect(normalized).toEqual(["c", "cpp", "csharp"]);
    expect(new Set(normalized).size).toBe(3);
  });

  test("a resume spelling and a GitHub spelling meet at the same key", () => {
    expect(normalizeSkillName("CSharp")).toBe(normalizeSkillName("C#"));
    expect(normalizeSkillName("Node.js")).toBe(normalizeSkillName("nodejs"));
  });

  test("multi-word skills lose their spaces so both sides agree", () => {
    expect(normalizeSkillName("Jupyter Notebook")).toBe("jupyternotebook");
  });

  test("a skill of pure punctuation normalizes to empty and can be dropped", () => {
    expect(normalizeSkillName("+++")).toBe("");
  });
});
