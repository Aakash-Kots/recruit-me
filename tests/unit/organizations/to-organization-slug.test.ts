import { describe, expect, test } from "vitest";
import { ORGANIZATION_SLUG_MAX_CHARACTERS } from "@/lib/constants/organizations";
import { toOrganizationSlug } from "@/lib/helpers/organizations/to-organization-slug";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toOrganizationSlug", () => {
  test("lowercases and joins words with single dashes", () => {
    expect(toOrganizationSlug("Acme  Robotics, Inc.")).toBe("acme-robotics-inc");
  });

  test("strips accents rather than the letters carrying them", () => {
    expect(toOrganizationSlug("Zürich Café")).toBe("zurich-cafe");
  });

  test("trims dashes from both ends", () => {
    expect(toOrganizationSlug("--Acme--")).toBe("acme");
  });

  test("collapses a name with no letters or digits to nothing", () => {
    expect(toOrganizationSlug("!!! ???")).toBe("");
  });

  test("caps the length without leaving a trailing dash", () => {
    const longName = `${"a".repeat(ORGANIZATION_SLUG_MAX_CHARACTERS - 1)} bbbb`;
    const slug = toOrganizationSlug(longName);

    expect(slug).toBe("a".repeat(ORGANIZATION_SLUG_MAX_CHARACTERS - 1));
    expect(slug.length).toBeLessThanOrEqual(ORGANIZATION_SLUG_MAX_CHARACTERS);
  });
});
