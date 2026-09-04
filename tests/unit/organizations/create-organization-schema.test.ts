import { describe, expect, test } from "vitest";
import { ORGANIZATION_NAME_MAX_CHARACTERS } from "@/lib/constants/organizations";
import { createOrganizationSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("createOrganizationSchema", () => {
  test("trims the name", () => {
    expect(createOrganizationSchema.parse({ name: "  Acme  " })).toEqual({
      name: "Acme",
    });
  });

  test("rejects an empty name", () => {
    expect(() => createOrganizationSchema.parse({ name: "   " })).toThrow();
  });

  test("rejects a name that yields no slug", () => {
    expect(() => createOrganizationSchema.parse({ name: "!!!" })).toThrow();
  });

  // The check runs on the derived slug, so casing and padding cannot dodge it.
  test("rejects a name whose slug is a reserved route segment", () => {
    expect(() => createOrganizationSchema.parse({ name: "New" })).toThrow();
    expect(() => createOrganizationSchema.parse({ name: " settings " })).toThrow();
  });

  test("accepts a name that merely contains a reserved word", () => {
    expect(createOrganizationSchema.parse({ name: "New Relic" })).toEqual({
      name: "New Relic",
    });
  });

  test("rejects a name longer than the cap", () => {
    expect(() =>
      createOrganizationSchema.parse({
        name: "a".repeat(ORGANIZATION_NAME_MAX_CHARACTERS + 1),
      }),
    ).toThrow();
  });
});
