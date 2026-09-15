import { describe, expect, it } from "vitest";
import { OrganizationRole } from "@/lib/enums/organizations";
import { canManageMember } from "@/lib/helpers/organizations/can-manage-member";
import type { WorkspaceMemberRow } from "@/lib/types/organizations";

function buildMember(memberId: string, role: OrganizationRole): WorkspaceMemberRow {
  return {
    memberId,
    userId: `user-${memberId}`,
    name: `Person ${memberId}`,
    email: `${memberId}@example.com`,
    image: null,
    role,
    joinedAt: new Date("2026-09-01T00:00:00Z"),
  };
}

describe("canManageMember", () => {
  it("never offers controls on the viewer's own row", () => {
    expect(
      canManageMember({
        viewerRole: OrganizationRole.Owner,
        viewerMemberId: "me",
        member: buildMember("me", OrganizationRole.Owner),
      }),
    ).toBe(false);
  });

  it("gives a plain member no controls at all", () => {
    expect(
      canManageMember({
        viewerRole: OrganizationRole.Member,
        viewerMemberId: "me",
        member: buildMember("other", OrganizationRole.Member),
      }),
    ).toBe(false);
  });

  it("keeps an admin's hands off owners", () => {
    expect(
      canManageMember({
        viewerRole: OrganizationRole.Admin,
        viewerMemberId: "me",
        member: buildMember("owner", OrganizationRole.Owner),
      }),
    ).toBe(false);
  });

  it("lets an admin manage admins and members", () => {
    expect(
      canManageMember({
        viewerRole: OrganizationRole.Admin,
        viewerMemberId: "me",
        member: buildMember("admin", OrganizationRole.Admin),
      }),
    ).toBe(true);
    expect(
      canManageMember({
        viewerRole: OrganizationRole.Admin,
        viewerMemberId: "me",
        member: buildMember("member", OrganizationRole.Member),
      }),
    ).toBe(true);
  });

  it("lets an owner manage other owners", () => {
    expect(
      canManageMember({
        viewerRole: OrganizationRole.Owner,
        viewerMemberId: "me",
        member: buildMember("owner", OrganizationRole.Owner),
      }),
    ).toBe(true);
  });
});
