import { describe, expect, test } from "vitest";
import { RoleCategory } from "@/lib/enums/roles";
import { toRoleCategory } from "@/lib/helpers/roles/to-role-category";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toRoleCategory", () => {
  test("reads a stored category back as the enum", () => {
    expect(toRoleCategory("design")).toBe(RoleCategory.Design);
  });

  test("defaults an unclassified row to general", () => {
    expect(toRoleCategory(null)).toBe(RoleCategory.General);
  });

  test("defaults an unknown value to general", () => {
    expect(toRoleCategory("astronaut")).toBe(RoleCategory.General);
  });
});
