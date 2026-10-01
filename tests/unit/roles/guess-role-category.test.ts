import { describe, expect, test } from "vitest";
import { RoleCategory } from "@/lib/enums/roles";
import { guessRoleCategory } from "@/lib/helpers/roles/guess-role-category";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("guessRoleCategory", () => {
  test.each([
    "Senior Backend Engineer",
    "Full-stack developer",
    "Front end lead",
    "iOS",
    "SRE",
    "Head of Engineering",
    "Engineering Manager",
    "Data Engineer",
    "ML Engineer",
    "Product Engineer",
  ])("reads %s as engineering", (name) => {
    expect(guessRoleCategory(name)).toBe(RoleCategory.Engineering);
  });

  test.each([
    ["Product Designer", RoleCategory.Design],
    ["UX researcher", RoleCategory.Design],
    ["Product Manager", RoleCategory.Product],
    ["Senior PM", RoleCategory.Product],
    ["Data Scientist", RoleCategory.Data],
    ["AI researcher", RoleCategory.Data],
    ["SDR, EMEA", RoleCategory.Sales],
    ["Account Executive", RoleCategory.Sales],
    ["Growth marketer", RoleCategory.Marketing],
    ["Technical Recruiter", RoleCategory.People],
    ["Head of People", RoleCategory.People],
    ["Customer Support Specialist", RoleCategory.CustomerSupport],
    ["Customer service agent", RoleCategory.CustomerSupport],
    ["Customer Success Manager", RoleCategory.Operations],
    ["Chief of Staff", RoleCategory.Operations],
  ])("reads %s as %s", (name, category) => {
    expect(guessRoleCategory(name)).toBe(category);
  });

  test("matches whole words only", () => {
    expect(guessRoleCategory("Emailer")).toBe(RoleCategory.General);
    expect(guessRoleCategory("npm maintainer")).toBe(RoleCategory.General);
  });

  test("falls back to general when nothing matches", () => {
    expect(guessRoleCategory("Founding team")).toBe(RoleCategory.General);
    expect(guessRoleCategory("")).toBe(RoleCategory.General);
  });
});
