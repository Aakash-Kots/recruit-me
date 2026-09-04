import { describe, expect, it } from "vitest";
import { OrganizationRole } from "@/lib/enums/organizations";
import { toGrantableRoles } from "@/lib/helpers/organizations/to-grantable-roles";

describe("toGrantableRoles", () => {
  it("lets an owner grant every role, owner included", () => {
    expect(toGrantableRoles(OrganizationRole.Owner)).toEqual([
      OrganizationRole.Owner,
      OrganizationRole.Admin,
      OrganizationRole.Member,
    ]);
  });

  it("keeps ownership out of an admin's reach", () => {
    expect(toGrantableRoles(OrganizationRole.Admin)).toEqual([
      OrganizationRole.Admin,
      OrganizationRole.Member,
    ]);
  });

  it("gives a member the same short list, which the server then refuses anyway", () => {
    expect(toGrantableRoles(OrganizationRole.Member)).not.toContain(
      OrganizationRole.Owner,
    );
  });
});
