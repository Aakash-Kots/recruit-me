import { describe, expect, test } from "vitest";
import { candidateProfileDetailsSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("candidateProfileDetailsSchema", () => {
  test("trims surrounding whitespace from text fields", () => {
    const result = candidateProfileDetailsSchema.parse({
      headline: "  Staff engineer  ",
      location: "  Berlin  ",
      yearsExperience: 6,
    });

    expect(result.headline).toBe("Staff engineer");
    expect(result.location).toBe("Berlin");
  });

  test("collapses an empty or whitespace-only field to null", () => {
    const result = candidateProfileDetailsSchema.parse({
      headline: "",
      location: "   ",
      yearsExperience: 0,
    });

    expect(result.headline).toBeNull();
    expect(result.location).toBeNull();
  });

  test("accepts explicit nulls for every field", () => {
    const result = candidateProfileDetailsSchema.parse({
      headline: null,
      location: null,
      yearsExperience: null,
    });

    expect(result).toEqual({
      headline: null,
      location: null,
      yearsExperience: null,
    });
  });

  test("rejects years of experience outside the supported range", () => {
    expect(() =>
      candidateProfileDetailsSchema.parse({
        headline: null,
        location: null,
        yearsExperience: 81,
      }),
    ).toThrow();

    expect(() =>
      candidateProfileDetailsSchema.parse({
        headline: null,
        location: null,
        yearsExperience: -1,
      }),
    ).toThrow();
  });

  test("rejects a fractional number of years", () => {
    expect(() =>
      candidateProfileDetailsSchema.parse({
        headline: null,
        location: null,
        yearsExperience: 5.5,
      }),
    ).toThrow();
  });

  test("rejects a headline longer than the column allows", () => {
    expect(() =>
      candidateProfileDetailsSchema.parse({
        headline: "a".repeat(121),
        location: null,
        yearsExperience: null,
      }),
    ).toThrow();
  });
});
