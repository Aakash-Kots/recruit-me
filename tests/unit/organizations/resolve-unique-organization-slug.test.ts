import { describe, expect, test } from "vitest";
import { ORGANIZATION_SLUG_MAX_CHARACTERS } from "@/lib/constants/organizations";
import { resolveUniqueOrganizationSlug } from "@/lib/helpers/organizations/resolve-unique-organization-slug";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveUniqueOrganizationSlug", () => {
  test("returns the base when nothing has taken it", () => {
    expect(
      resolveUniqueOrganizationSlug({ base: "acme", takenSlugs: ["other"] }),
    ).toBe("acme");
  });

  test("starts numbering at 2 when the base is taken", () => {
    expect(
      resolveUniqueOrganizationSlug({ base: "acme", takenSlugs: ["acme"] }),
    ).toBe("acme-2");
  });

  test("skips every taken counter", () => {
    expect(
      resolveUniqueOrganizationSlug({
        base: "acme",
        takenSlugs: ["acme", "acme-2", "acme-3"],
      }),
    ).toBe("acme-4");
  });

  test("treats reserved words passed as taken like any other slug", () => {
    expect(
      resolveUniqueOrganizationSlug({ base: "new", takenSlugs: ["new"] }),
    ).toBe("new-2");
  });

  test("shortens a full-length base so the counter still fits", () => {
    const base = "a".repeat(ORGANIZATION_SLUG_MAX_CHARACTERS);
    const slug = resolveUniqueOrganizationSlug({ base, takenSlugs: [base] });

    expect(slug.endsWith("-2")).toBe(true);
    expect(slug.length).toBe(ORGANIZATION_SLUG_MAX_CHARACTERS);
  });
});
